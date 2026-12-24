import { hasTestDatabase } from '../../../test/test-env';
import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { PrismaService } from '../prisma/prisma.service';
import { HappyHourService } from '../happy-hour/happy-hour.service';
import { OrdersService } from '../orders/orders.service';
import { CartService } from '../cart/cart.service';
import { PaymentsService } from './payments.service';
import { SETUP_TIMEOUT_MS } from '../../../test/setup-timeout';

type FakeSession = {
    id: string;
    url: string;
    status: string;
    payment_status: string;
    payment_intent: string;
    metadata: Record<string, string>;
    charged: number;
};

const run = Date.now().toString(36);
const settled = (jobs: Promise<unknown>[]) =>
    Promise.allSettled(jobs).then((results) => results.filter((r) => r.status === 'fulfilled').length);

/** Runs against a real PostgreSQL, because these bugs only appear with concurrent transactions. */
describe.skipIf(!hasTestDatabase)('orders and payments with concurrent guests', () => {
    let prisma: PrismaService;
    let orders: OrdersService;
    let cart: CartService;
    let payments: PaymentsService;
    let tenantId: string;
    let tableId: string;
    let menuItemId: string;
    let sessions: Map<string, FakeSession>;

    const stripe = {
        checkout: {
            sessions: {
                create: async (params: any) => {
                    const id = `cs_${run}_${crypto.randomUUID()}`;
                    const session: FakeSession = {
                        id,
                        url: `https://stripe.test/${id}`,
                        status: 'open',
                        payment_status: 'unpaid',
                        payment_intent: `pi_${id}`,
                        metadata: params.metadata,
                        charged: params.line_items.reduce(
                            (sum: number, line: any) => sum + line.price_data.unit_amount * line.quantity,
                            0,
                        ),
                    };
                    sessions.set(id, session);
                    return session;
                },
                retrieve: async (id: string) => sessions.get(id),
                expire: async (id: string) => {
                    const session = sessions.get(id)!;
                    if (session.status !== 'open') throw new Error('Session is not open');
                    session.status = 'expired';
                    return session;
                },
            },
        },
        webhooks: { constructEvent: (payload: Buffer) => JSON.parse(payload.toString()) },
    };

    const sessionOf = (transactionId: string) =>
        [...sessions.values()].find((s) => s.metadata.transactionId === transactionId)!;

    const webhook = (type: string, object: object) =>
        payments.handleWebhook(Buffer.from(JSON.stringify({ type, data: { object } })), 'signature');

    /** The guest completes the Stripe page; Stripe refuses if it has been closed. */
    async function pay(transactionId: string) {
        const session = sessionOf(transactionId);
        if (session.status !== 'open') throw new Error('Session is not open');
        Object.assign(session, { status: 'complete', payment_status: 'paid' });
        await webhook('checkout.session.completed', session);
        return session.charged;
    }

    const createOrder = (prices: number[]) =>
        prisma.order.create({
            data: {
                tenantId,
                totalAmount: prices.reduce((a, b) => a + b, 0),
                items: { create: prices.map((price) => ({ menuItemId, quantity: 1, priceAtOrder: price })) },
            },
            include: { items: { orderBy: { id: 'asc' } } },
        });

    const readOrder = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { items: true } });

    const guest = (id: string) => ({ guestSessionId: id, guestName: id, tipAmount: 0 });

    const addDish = (sessionId: string, id: string) =>
        prisma.cartItem.create({
            data: { cartSessionId: sessionId, menuItemId, quantity: 1, guestSessionId: id, guestName: id },
        });

    beforeAll(async () => {
        prisma = new PrismaService();
        await prisma.$connect();
        orders = new OrdersService(prisma, new HappyHourService(prisma));
        cart = new CartService(prisma, orders);
        payments = new PaymentsService(prisma);
        (payments as any).stripe = stripe;

        const user = await prisma.user.create({ data: { email: `${run}@example.com` } });
        const tenant = await prisma.tenant.create({
            data: { name: 'Test', slug: `test-${run}`, ownerId: user.id, settings: { create: { workingHours: {} } } },
        });
        tenantId = tenant.id;
        tableId = (await prisma.table.create({ data: { tenantId, name: 'T1', capacity: 4 } })).id;
        const category = await prisma.menuCategory.create({ data: { tenantId, name: 'Food' } });
        menuItemId = (
            await prisma.menuItem.create({ data: { tenantId, categoryId: category.id, name: 'Dish', price: 4.99 } })
        ).id;
    }, SETUP_TIMEOUT_MS);

    beforeEach(() => {
        sessions = new Map();
    });

    afterAll(async () => {
        await prisma.$disconnect();
    });

    describe('orders', () => {
        it('turns one cart into exactly one order', async () => {
            const session = await prisma.cartSession.create({ data: { isTakeaway: true } });
            await addDish(session.id, 'a');

            const jobs = Array.from({ length: 6 }, () =>
                orders.createOrderFromCart({ cartSessionId: session.id, customerName: `race-${session.id}` }),
            );

            expect(await settled(jobs)).toBe(1);
            expect(await prisma.order.count({ where: { customerName: `race-${session.id}` } })).toBe(1);
        });

        it('keeps every confirmation and creates one order when guests confirm together', async () => {
            const session = await prisma.cartSession.create({ data: { tableId } });
            const guests = ['a', 'b', 'c', 'd', 'e'];
            for (const id of guests) await addDish(session.id, id);
            const before = await prisma.order.count({ where: { tableId } });

            const results = await Promise.all(guests.map((id) => cart.toggleReady(tableId, id)));

            const after = await prisma.cartSession.findUniqueOrThrow({ where: { id: session.id } });
            expect([...after.confirmedGuests].sort()).toEqual(guests);
            expect(after.isActive).toBe(false);
            expect(results.filter((r) => (r.data as any).createdOrderId)).toHaveLength(1);
            expect((await prisma.order.count({ where: { tableId } })) - before).toBe(1);
        });

        it('takes the last confirmation back when the order cannot be created', async () => {
            const session = await prisma.cartSession.create({ data: { tableId } });
            await addDish(session.id, 'a');
            await prisma.menuItem.update({ where: { id: menuItemId }, data: { isActive: false } });

            await expect(cart.toggleReady(tableId, 'a')).rejects.toThrow('sold out');
            await prisma.menuItem.update({ where: { id: menuItemId }, data: { isActive: true } });

            const after = await prisma.cartSession.findUniqueOrThrow({ where: { id: session.id } });
            expect(after).toMatchObject({ isActive: true, confirmedGuests: [] });
            await prisma.cartSession.update({ where: { id: session.id }, data: { isActive: false } });
        });

        it('rejects adding a dish to a closed cart', async () => {
            const session = await prisma.cartSession.create({ data: { isTakeaway: true, isActive: false } });

            await expect(
                cart.addItemForSession(session.id, {
                    menuItemId,
                    quantity: 1,
                    guestSessionId: 'a',
                    guestName: 'a',
                    selectedOptionIds: [],
                }),
            ).rejects.toThrow('already been closed');
        });

        it('stores happy hour prices in whole cents', async () => {
            const rule = await prisma.happyHourRule.create({
                data: {
                    tenantId,
                    name: '15%',
                    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
                    startTime: '00:00',
                    endTime: '23:59',
                    discountType: 'PERCENTAGE',
                    discountValue: 15,
                },
            });
            const session = await prisma.cartSession.create({ data: { isTakeaway: true } });
            await prisma.cartItem.create({
                data: { cartSessionId: session.id, menuItemId, quantity: 3, guestSessionId: 'a', guestName: 'a' },
            });

            const order = await orders.createOrderFromCart({ cartSessionId: session.id });
            await prisma.happyHourRule.delete({ where: { id: rule.id } });

            expect(Number(order.items[0].priceAtOrder)).toBe(4.24);
            expect(Number(order.totalAmount)).toBe(12.72);
        });
    });

    describe('payments', () => {
        it('counts one payment once, however many times it is reported', async () => {
            const order = await createOrder([20, 20]);
            const { transactionId } = await payments.createEqualSplitPayment(order.id, { ...guest('a'), totalParts: 4 });
            const session = sessionOf(transactionId);
            Object.assign(session, { status: 'complete', payment_status: 'paid' });

            await Promise.all([
                ...Array.from({ length: 4 }, () => webhook('checkout.session.completed', session)),
                payments.verifyPaymentSession(order.id, session.id),
                payments.verifyPaymentSession(order.id, session.id),
            ]);

            const after = await readOrder(order.id);
            expect(Number(after.paidAmount)).toBe(10);
            expect(after.paymentStatus).toBe('partially_paid');
        });

        it('closes a 10.00 bill split between three guests, even when all pay at once', async () => {
            const order = await createOrder([10]);

            const shares = await Promise.all(
                ['a', 'b', 'c'].map((id) => payments.createEqualSplitPayment(order.id, { ...guest(id), totalParts: 3 })),
            );
            const charged = await Promise.all(shares.map((share) => pay(share.transactionId)));

            expect(charged.sort()).toEqual([333, 333, 334]);
            expect(await readOrder(order.id)).toMatchObject({ paymentStatus: 'paid' });
        });

        it('never offers the full bill to two guests', async () => {
            const order = await createOrder([30]);
            const jobs = ['a', 'b', 'c'].map((id) => payments.createFullPayment(order.id, guest(id)));

            expect(await settled(jobs)).toBe(1);
        });

        it('replaces the guest’s own unfinished payment and closes its Stripe page', async () => {
            const order = await createOrder([30]);
            const first = await payments.createFullPayment(order.id, guest('a'));
            const second = await payments.createFullPayment(order.id, guest('a'));

            expect(sessionOf(first.transactionId).status).toBe('expired');
            await expect(pay(first.transactionId)).rejects.toThrow('not open');
            expect(await pay(second.transactionId)).toBe(3000);
            expect(Number((await readOrder(order.id)).paidAmount)).toBe(30);
        });

        it('frees an abandoned payment only after its Stripe page is closed', async () => {
            const order = await createOrder([10, 20]);
            const itemIds = [order.items[0].id];
            const old = await payments.createItemSplitPayment(order.id, { ...guest('a'), itemIds });

            await expect(payments.createItemSplitPayment(order.id, { ...guest('b'), itemIds })).rejects.toThrow(
                'being paid by another guest',
            );

            await prisma.paymentTransaction.update({
                where: { id: old.transactionId },
                data: { createdAt: new Date(Date.now() - 11 * 60_000) },
            });
            const next = await payments.createItemSplitPayment(order.id, { ...guest('b'), itemIds });

            expect(sessionOf(old.transactionId).status).toBe('expired');
            await pay(next.transactionId);
            const paidItem = (await readOrder(order.id)).items.find((item) => item.id === itemIds[0]);
            expect(paidItem?.paidByGuestId).toBe('b');
        });

        it('records an abandoned payment that was paid after all instead of charging again', async () => {
            const order = await createOrder([15]);
            const old = await payments.createFullPayment(order.id, guest('a'));
            Object.assign(sessionOf(old.transactionId), { status: 'complete', payment_status: 'paid' });
            await prisma.paymentTransaction.update({
                where: { id: old.transactionId },
                data: { createdAt: new Date(Date.now() - 11 * 60_000) },
            });

            await expect(payments.createFullPayment(order.id, guest('b'))).rejects.toThrow('No remaining balance');
            expect(await readOrder(order.id)).toMatchObject({ paymentStatus: 'paid' });
        });

        it('lets a guest cancel and frees the dishes', async () => {
            const order = await createOrder([10, 20]);
            const itemIds = order.items.map((item) => item.id);
            await payments.createItemSplitPayment(order.id, { ...guest('a'), itemIds });

            expect(await payments.unlockItems(order.id, 'a')).toEqual({ unlocked: 2 });
            const next = await payments.createItemSplitPayment(order.id, { ...guest('b'), itemIds });
            expect(await pay(next.transactionId)).toBe(3000);
        });

        it('does not let selected dishes exceed what is left after an equal split', async () => {
            const order = await createOrder([10, 30]);
            const half = await payments.createEqualSplitPayment(order.id, { ...guest('a'), totalParts: 2 });
            await pay(half.transactionId);
            const expensive = order.items.find((item) => Number(item.priceAtOrder) === 30)!;

            await expect(
                payments.createItemSplitPayment(order.id, { ...guest('b'), itemIds: [expensive.id] }),
            ).rejects.toThrow('cost more than what is left');
            const rest = await payments.createFullPayment(order.id, guest('b'));
            expect(await pay(rest.transactionId)).toBe(2000);
        });

        it('gives the reservation back when Stripe is unavailable', async () => {
            const order = await createOrder([12]);
            const { create } = stripe.checkout.sessions;
            stripe.checkout.sessions.create = async () => {
                throw new Error('Stripe is down');
            };
            await expect(payments.createFullPayment(order.id, guest('a'))).rejects.toThrow('Stripe is down');
            stripe.checkout.sessions.create = create;

            expect((await payments.createFullPayment(order.id, guest('b'))).amount).toBe(12);
        });

        it('waits for the money when the payment method is delayed', async () => {
            const order = await createOrder([12]);
            const { transactionId } = await payments.createFullPayment(order.id, guest('a'));
            const session = sessionOf(transactionId);
            session.status = 'complete';

            await webhook('checkout.session.completed', session);
            expect(Number((await readOrder(order.id)).paidAmount)).toBe(0);

            session.payment_status = 'paid';
            await webhook('checkout.session.async_payment_succeeded', session);
            expect((await readOrder(order.id)).paymentStatus).toBe('paid');
        });

        it('rejects a payment session of another order', async () => {
            const [first, second] = [await createOrder([10]), await createOrder([10])];
            const { transactionId } = await payments.createFullPayment(first.id, guest('a'));

            await expect(payments.verifyPaymentSession(second.id, sessionOf(transactionId).id)).rejects.toThrow(
                'does not belong',
            );
        });

        it('asks Stripe to retry when a webhook cannot be processed', async () => {
            const broken = new PaymentsService({
                $transaction: async () => {
                    throw new Error('Database is down');
                },
            } as never);
            (broken as any).stripe = stripe;
            const object = { payment_status: 'paid', metadata: { type: 'order_payment', transactionId: 'x' } };
            const payload = Buffer.from(JSON.stringify({ type: 'checkout.session.completed', data: { object } }));

            await expect(broken.handleWebhook(payload, 'signature')).rejects.toThrow('Webhook handler failed');
        });
    });
});
