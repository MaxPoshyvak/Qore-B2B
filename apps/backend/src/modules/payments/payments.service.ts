import {
    BadRequestException,
    ConflictException,
    Injectable,
    InternalServerErrorException,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import Stripe from 'stripe';
import { PrismaService } from 'src/modules/prisma/prisma.service';
import { env } from 'src/config/env';
import {
    PaymentStatus,
    PaymentTransaction,
    PaymentTransactionStatus,
    Prisma,
    SplitType,
} from '@my-app/database';
import {
    CreateEqualSplitPaymentDto,
    CreateItemSplitPaymentDto,
    CreateOrderPaymentDto,
    OrderBillStatusResponse,
    OrderPaymentSessionResponse,
    VerifyPaymentResponse,
    calculateEqualShare,
    roundMoney,
    toMinorUnits,
} from '@my-app/types';

/** How long an unfinished payment holds its part of the bill before other guests can take it over. */
const RESERVATION_TTL_MS = 10 * 60 * 1000;

/** Stripe requires at least 30 minutes; the extra minute covers clock differences. */
const CHECKOUT_LIFETIME_SECONDS = 31 * 60;

const BALANCE_RESERVED_MESSAGE =
    'Another guest is paying the rest of this bill right now. Please try again in a few minutes.';

type PayableOrder = Prisma.OrderGetPayload<{ include: { tenant: { include: { settings: true } } } }> & {
    currency: string;
};

type CheckoutLine = { name: string; description: string; unitPrice: number; quantity: number };

type ReservationContext = {
    tx: Prisma.TransactionClient;
    /** Unpaid money that no other guest is paying right now. */
    available: number;
    unpaid: number;
    totalAmount: number;
    pendingIds: Set<string>;
};

@Injectable()
export class PaymentsService {
    private readonly logger = new Logger(PaymentsService.name);
    private readonly stripe = new Stripe(env.STRIPE_SECRET_KEY);

    constructor(private readonly prisma: PrismaService) {}

    /**
     * Get the live billing breakdown for an order: total, paid, remaining balance,
     * status of each dish (paid, locked, available), and transaction history.
     */
    async getBillStatus(orderId: string, guestSessionId?: string): Promise<OrderBillStatusResponse> {
        const order = await this.prisma.order.findUnique({
            where: { id: orderId },
            include: {
                tenant: { include: { settings: true } },
                table: true,
                items: {
                    include: { menuItem: true },
                    orderBy: { id: 'asc' },
                },
                payments: {
                    where: { status: PaymentTransactionStatus.succeeded },
                    orderBy: { createdAt: 'desc' },
                },
            },
        });

        if (!order) {
            throw new NotFoundException('Order not found');
        }

        // Automatic lock cleanup for stale locks older than 10 minutes
        const tenMinutesAgo = new Date(Date.now() - RESERVATION_TTL_MS);
        await this.prisma.orderItem.updateMany({
            where: {
                orderId,
                isLockedForPayment: true,
                paidByGuestId: null,
                lockedAt: { lt: tenMinutesAgo },
            },
            data: {
                isLockedForPayment: false,
                lockedAt: null,
                lockedBySessionId: null,
            },
        });

        const totalAmount = Number(order.totalAmount);
        const paidAmount = Number(order.paidAmount);
        const remainingAmount = roundMoney(Math.max(0, totalAmount - paidAmount), order.tenant?.settings?.currency);

        return {
            orderId: order.id,
            tableId: order.tableId,
            tableName: order.table?.name ?? null,
            currency: order.tenant?.settings?.currency ?? 'USD',
            totalAmount,
            paidAmount,
            remainingAmount,
            paymentStatus: order.paymentStatus,
            items: order.items.map((item) => {
                const isLocked = Boolean(
                    item.isLockedForPayment &&
                    item.lockedAt &&
                    item.lockedAt > tenMinutesAgo,
                );
                return {
                    id: item.id,
                    menuItemId: item.menuItemId,
                    menuItemName: item.menuItem?.name ?? 'Item',
                    quantity: item.quantity,
                    priceAtOrder: Number(item.priceAtOrder),
                    guestSessionId: item.guestSessionId,
                    guestName: item.guestName,
                    paidByGuestId: item.paidByGuestId,
                    isLocked,
                    lockedBySessionId: isLocked ? item.lockedBySessionId : null,
                    isMine: Boolean(guestSessionId && item.guestSessionId === guestSessionId),
                };
            }),
            transactions: order.payments.map((p) => ({
                id: p.id,
                guestName: p.guestName,
                amount: Number(p.amount),
                tipAmount: Number(p.tipAmount),
                totalCharged: Number(p.totalCharged),
                status: p.status,
                splitType: p.splitType,
                paidAt: p.paidAt ? p.paidAt.toISOString() : null,
            })),
        };
    }

    /**
     * Creates a Stripe Checkout session to pay the entire unpaid balance (Phase 1).
     */
    async createFullPayment(orderId: string, dto: CreateOrderPaymentDto): Promise<OrderPaymentSessionResponse> {
        const order = await this.getPayableOrder(orderId);
        const { txn, amount } = await this.reservePayment(order, dto, SplitType.full, async ({ available }) => ({
            amount: available,
        }));

        return this.openCheckout(order, txn, amount, dto, [
            {
                name: `Order #${this.shortId(order.id)} Payment`,
                description: `Order at ${order.tenant.name}`,
                unitPrice: amount,
                quantity: 1,
            },
        ]);
    }

    /**
     * Split bill equally among N people (Phase 2).
     */
    async createEqualSplitPayment(
        orderId: string,
        dto: CreateEqualSplitPaymentDto,
    ): Promise<OrderPaymentSessionResponse> {
        const order = await this.getPayableOrder(orderId);
        const { txn, amount } = await this.reservePayment(
            order,
            dto,
            SplitType.equal,
            async ({ available, totalAmount }) => ({
                amount: calculateEqualShare(totalAmount, available, dto.totalParts, order.currency),
            }),
            dto.totalParts,
        );

        return this.openCheckout(order, txn, amount, dto, [
            {
                name: `Order #${this.shortId(order.id)} Share (1 of ${dto.totalParts})`,
                description: `Equal split payment for order at ${order.tenant.name}`,
                unitPrice: amount,
                quantity: 1,
            },
        ]);
    }

    /**
     * Split bill by selecting specific dishes (Phase 2).
     * Locks items atomically to prevent concurrent double-charging.
     */
    async createItemSplitPayment(
        orderId: string,
        dto: CreateItemSplitPaymentDto,
    ): Promise<OrderPaymentSessionResponse> {
        const order = await this.getPayableOrder(orderId);
        const lines: CheckoutLine[] = [];

        const { txn, amount } = await this.reservePayment(
            order,
            dto,
            SplitType.by_item,
            async ({ tx, available, unpaid, pendingIds }) => {
                const items = await tx.orderItem.findMany({
                    where: { id: { in: dto.itemIds }, orderId },
                    include: { menuItem: true },
                });

                if (items.length !== dto.itemIds.length) {
                    throw new NotFoundException('One or more selected items were not found in this order');
                }

                for (const item of items) {
                    const name = item.menuItem?.name || 'Item';
                    if (item.paidByGuestId) {
                        throw new BadRequestException(`"${name}" has already been paid`);
                    }
                    if (item.paymentTransactionId && pendingIds.has(item.paymentTransactionId)) {
                        throw new ConflictException(`"${name}" is currently being paid by another guest`);
                    }
                    lines.push({
                        name: `${item.menuItem?.name || 'Dish'} (x${item.quantity})`,
                        description: `Item payment for order #${this.shortId(order.id)}`,
                        unitPrice: roundMoney(Number(item.priceAtOrder), order.currency),
                        quantity: item.quantity,
                    });
                }

                const itemsSum = roundMoney(
                    lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
                    order.currency,
                );
                // Part of the bill may already be covered by an equal split.
                if (itemsSum > unpaid) {
                    throw new BadRequestException(
                        'The selected items cost more than what is left on the bill. Please pay the remaining balance instead.',
                    );
                }
                if (itemsSum > available) throw new ConflictException(BALANCE_RESERVED_MESSAGE);

                return { amount: itemsSum, itemIds: dto.itemIds };
            },
        );

        return this.openCheckout(order, txn, amount, dto, lines, { itemIds: JSON.stringify(dto.itemIds) });
    }

    private shortId(id: string): string {
        return id.slice(-6).toUpperCase();
    }

    private async getPayableOrder(orderId: string) {
        const order = await this.prisma.order.findUnique({
            where: { id: orderId },
            include: { tenant: { include: { settings: true } } },
        });

        if (!order) {
            throw new NotFoundException('Order not found');
        }

        if (order.paymentStatus === PaymentStatus.paid) {
            throw new BadRequestException('This order is already fully paid');
        }

        return { ...order, currency: order.tenant.settings?.currency || 'USD' };
    }

    /**
     * Records a pending payment that holds its part of the bill until it is paid or closed.
     *
     * The order row is locked while the amount is calculated, so guests who tap "Pay" at the
     * same moment can never be offered the same money twice.
     */
    private async reservePayment(
        order: PayableOrder,
        payer: { guestSessionId?: string; guestName?: string; tipAmount: number },
        splitType: SplitType,
        calculate: (context: ReservationContext) => Promise<{ amount: number; itemIds?: string[] }>,
        splitPayerCount?: number,
    ): Promise<{ txn: PaymentTransaction; amount: number }> {
        await this.releasePendingPayments(order.id, payer.guestSessionId);

        return this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;

            const { totalAmount, paidAmount } = await tx.order.findUniqueOrThrow({
                where: { id: order.id },
                select: { totalAmount: true, paidAmount: true },
            });
            const pending = await tx.paymentTransaction.findMany({
                where: { orderId: order.id, status: PaymentTransactionStatus.pending },
                select: { id: true, amount: true },
            });

            const total = roundMoney(Number(totalAmount), order.currency);
            const unpaid = roundMoney(Math.max(0, total - Number(paidAmount)), order.currency);
            const reserved = pending.reduce((sum, payment) => sum + Number(payment.amount), 0);
            const available = roundMoney(Math.max(0, unpaid - reserved), order.currency);

            if (unpaid <= 0) throw new BadRequestException('No remaining balance left on this order');
            if (available <= 0) throw new ConflictException(BALANCE_RESERVED_MESSAGE);

            const { amount, itemIds } = await calculate({
                tx,
                available,
                unpaid,
                totalAmount: total,
                pendingIds: new Set(pending.map((payment) => payment.id)),
            });
            if (amount <= 0) throw new BadRequestException('There is nothing to pay for this selection');

            const tipAmount = roundMoney(payer.tipAmount, order.currency);
            const txn = await tx.paymentTransaction.create({
                data: {
                    orderId: order.id,
                    tenantId: order.tenantId,
                    guestSessionId: payer.guestSessionId ?? null,
                    guestName: payer.guestName ?? null,
                    amount: new Prisma.Decimal(amount),
                    tipAmount: new Prisma.Decimal(tipAmount),
                    totalCharged: new Prisma.Decimal(roundMoney(amount + tipAmount, order.currency)),
                    status: PaymentTransactionStatus.pending,
                    splitType,
                    splitPayerCount,
                },
            });

            if (itemIds) {
                await tx.orderItem.updateMany({
                    where: { id: { in: itemIds } },
                    data: {
                        isLockedForPayment: true,
                        lockedAt: new Date(),
                        lockedBySessionId: payer.guestSessionId,
                        paymentTransactionId: txn.id,
                    },
                });
            }

            return { txn, amount };
        });
    }

    /** Opens Stripe Checkout for a reserved payment, or gives the reservation back if that fails. */
    private async openCheckout(
        order: PayableOrder,
        txn: PaymentTransaction,
        amount: number,
        dto: { originUrl?: string },
        lines: CheckoutLine[],
        metadata: Record<string, string> = {},
    ): Promise<OrderPaymentSessionResponse> {
        const tipAmount = Number(txn.tipAmount);
        const result = { transactionId: txn.id, amount, tipAmount, total: Number(txn.totalCharged) };
        const baseUrl = dto.originUrl || `${env.FRONTEND_URL}/${order.tenant.slug}/order/${order.id}`;

        if (order.tenant.slug === 'demo') {
            await this.fulfillPaymentTransaction(txn.id, `demo_pi_${txn.id}`);
            return { url: `${baseUrl}?payment=success&demo=1`, ...result };
        }

        const allLines =
            tipAmount > 0
                ? [
                      ...lines,
                      {
                          name: 'Gratuity / Tip',
                          description: 'Tip for the staff',
                          unitPrice: tipAmount,
                          quantity: 1,
                      },
                  ]
                : lines;

        try {
            const session = await this.stripe.checkout.sessions.create({
                mode: 'payment',
                line_items: allLines.map((line) => ({
                    price_data: {
                        currency: order.currency.toLowerCase(),
                        product_data: { name: line.name, description: line.description },
                        unit_amount: toMinorUnits(line.unitPrice, order.currency),
                    },
                    quantity: line.quantity,
                })),
                success_url: `${baseUrl}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
                cancel_url: `${baseUrl}?payment=cancelled`,
                expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_LIFETIME_SECONDS,
                metadata: {
                    type: 'order_payment',
                    orderId: order.id,
                    transactionId: txn.id,
                    splitType: txn.splitType,
                    tenantId: order.tenantId,
                    ...metadata,
                },
            });

            await this.prisma.paymentTransaction.update({
                where: { id: txn.id },
                data: { stripeSessionId: session.id },
            });

            return { url: session.url!, ...result };
        } catch (error) {
            await this.cancelPendingTransaction(txn.id);
            throw error;
        }
    }

    /**
     * Unlock items when guest cancels payment or closes the split modal.
     */
    async unlockItems(orderId: string, guestSessionId: string): Promise<{ unlocked: number }> {
        const lockedByGuest = { orderId, lockedBySessionId: guestSessionId, isLockedForPayment: true, paidByGuestId: null };
        const before = await this.prisma.orderItem.count({ where: lockedByGuest });

        await this.releasePendingPayments(orderId, guestSessionId);

        const after = await this.prisma.orderItem.count({ where: lockedByGuest });
        return { unlocked: before - after };
    }

    /**
     * Closes the guest's own unfinished payments and any payment abandoned for too long.
     * The Stripe page is closed first, so money can't arrive for a part of the bill that
     * was already offered to someone else.
     */
    private async releasePendingPayments(orderId: string, guestSessionId?: string): Promise<void> {
        const abandonedBefore = new Date(Date.now() - RESERVATION_TTL_MS);
        const candidates = await this.prisma.paymentTransaction.findMany({
            where: {
                orderId,
                status: PaymentTransactionStatus.pending,
                OR: [
                    { createdAt: { lt: abandonedBefore } },
                    // Without a Stripe id the checkout is still being opened by a parallel request.
                    ...(guestSessionId ? [{ guestSessionId, stripeSessionId: { not: null } }] : []),
                ],
            },
            select: { id: true, stripeSessionId: true },
        });

        for (const candidate of candidates) {
            if (!candidate.stripeSessionId || (await this.closeCheckout(candidate.id, candidate.stripeSessionId))) {
                await this.cancelPendingTransaction(candidate.id);
            }
        }
    }

    /** Returns true once the Stripe page can no longer take money. Records the payment if it already did. */
    private async closeCheckout(transactionId: string, stripeSessionId: string): Promise<boolean> {
        try {
            await this.stripe.checkout.sessions.expire(stripeSessionId);
            return true;
        } catch {
            // Stripe refuses to expire a page that is already expired or completed.
            const session = await this.stripe.checkout.sessions.retrieve(stripeSessionId);
            if (session.status === 'expired') return true;
            if (session.payment_status === 'paid') {
                await this.fulfillPaymentTransaction(transactionId, session.payment_intent as string);
            }
            return false;
        }
    }

    private async cancelPendingTransaction(transactionId: string): Promise<void> {
        await this.prisma.$transaction(async (tx) => {
            const cancelled = await tx.paymentTransaction.updateMany({
                where: { id: transactionId, status: PaymentTransactionStatus.pending },
                data: { status: PaymentTransactionStatus.cancelled },
            });
            if (cancelled.count === 0) return;

            await tx.orderItem.updateMany({
                where: { paymentTransactionId: transactionId, paidByGuestId: null },
                data: {
                    isLockedForPayment: false,
                    lockedAt: null,
                    lockedBySessionId: null,
                    paymentTransactionId: null,
                },
            });
        });
    }

    /**
     * Fulfill payment transaction atomically. Safe to call multiple times (idempotent).
     */
    async fulfillPaymentTransaction(
        transactionId: string,
        stripePaymentIntentId?: string,
    ): Promise<void> {
        await this.prisma.$transaction(async (tx) => {
            // The webhook and the guest's return page run at the same time. Only the call that
            // actually changes the status may add the money, so the update itself is the check.
            const claimed = await tx.paymentTransaction.updateMany({
                where: { id: transactionId, status: { not: PaymentTransactionStatus.succeeded } },
                data: {
                    status: PaymentTransactionStatus.succeeded,
                    ...(stripePaymentIntentId && { stripePaymentIntentId }),
                    paidAt: new Date(),
                },
            });
            if (claimed.count === 0) return;

            const txn = await tx.paymentTransaction.findUniqueOrThrow({ where: { id: transactionId } });

            // If split by items, mark those items as paid
            if (txn.splitType === SplitType.by_item) {
                await tx.orderItem.updateMany({
                    where: { paymentTransactionId: txn.id },
                    data: {
                        paidByGuestId: txn.guestSessionId || 'guest',
                        isLockedForPayment: false,
                        lockedAt: null,
                        lockedBySessionId: null,
                    },
                });
            }

            // Increment paidAmount on order
            const updatedOrder = await tx.order.update({
                where: { id: txn.orderId },
                data: {
                    paidAmount: { increment: txn.amount },
                },
            });

            // Check if order is fully paid or partially paid
            const isFullyPaid =
                toMinorUnits(Number(updatedOrder.paidAmount)) >= toMinorUnits(Number(updatedOrder.totalAmount));
            await tx.order.update({
                where: { id: txn.orderId },
                data: {
                    paymentStatus: isFullyPaid ? PaymentStatus.paid : PaymentStatus.partially_paid,
                    paymentMethod: 'stripe',
                },
            });

            this.logger.log(
                `Payment fulfilled for Order #${txn.orderId}. New paidAmount: ${updatedOrder.paidAmount}. Status: ${
                    isFullyPaid ? 'paid' : 'partially_paid'
                }`,
            );
        });
    }

    /**
     * Verify payment status directly with Stripe upon return from Checkout.
     */
    async verifyPaymentSession(orderId: string, sessionId: string): Promise<VerifyPaymentResponse> {
        const session = await this.stripe.checkout.sessions.retrieve(sessionId);

        if (session.metadata?.orderId !== orderId) {
            throw new BadRequestException('This payment does not belong to the order');
        }

        if (session.payment_status === 'paid') {
            const transactionId = session.metadata?.transactionId;
            if (transactionId) {
                await this.fulfillPaymentTransaction(
                    transactionId,
                    session.payment_intent as string,
                );
            }
        }

        const order = await this.prisma.order.findUnique({
            where: { id: orderId },
        });

        if (!order) {
            throw new NotFoundException('Order not found');
        }

        const totalAmount = Number(order.totalAmount);
        const paidAmount = Number(order.paidAmount);
        const remainingAmount = roundMoney(Math.max(0, totalAmount - paidAmount));

        return {
            paid: session.payment_status === 'paid',
            paymentStatus: order.paymentStatus,
            paidAmount,
            totalAmount,
            remainingAmount,
        };
    }

    /**
     * Handles Stripe Webhook events for order payments.
     */
    async handleWebhook(payload: Buffer, signature: string): Promise<{ received: true }> {
        let event: Stripe.Event;

        try {
            event = this.stripe.webhooks.constructEvent(
                payload,
                signature,
                env.STRIPE_WEBHOOK_SECRET,
            );
        } catch (err: any) {
            throw new BadRequestException(`Webhook Error: ${err.message}`);
        }

        try {
            switch (event.type) {
                case 'checkout.session.completed':
                case 'checkout.session.async_payment_succeeded': {
                    const session = event.data.object as Stripe.Checkout.Session;
                    // Delayed payment methods complete the page first and bring the money later.
                    if (
                        session.metadata?.type === 'order_payment' &&
                        session.metadata?.transactionId &&
                        session.payment_status !== 'unpaid'
                    ) {
                        await this.fulfillPaymentTransaction(
                            session.metadata.transactionId,
                            session.payment_intent as string,
                        );
                    }
                    break;
                }

                case 'checkout.session.async_payment_failed':
                case 'checkout.session.expired': {
                    const session = event.data.object as Stripe.Checkout.Session;
                    if (session.metadata?.type === 'order_payment' && session.metadata?.transactionId) {
                        await this.cancelPendingTransaction(session.metadata.transactionId);
                    }
                    break;
                }
            }
        } catch (error) {
            // A non-2xx answer makes Stripe deliver the event again, so a paid bill is never lost.
            this.logger.error(`Error processing webhook event ${event.type}:`, error);
            throw new InternalServerErrorException('Webhook handler failed');
        }

        return { received: true };
    }
}
