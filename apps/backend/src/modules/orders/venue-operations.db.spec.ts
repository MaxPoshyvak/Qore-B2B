import { hasTestDatabase } from '../../../test/test-env';
import 'reflect-metadata';
import { afterAll, afterEach, beforeAll, describe, expect, it, setSystemTime } from 'bun:test';
import type { Prisma } from '@my-app/database';
import { PrismaService } from '../prisma/prisma.service';
import { UpsellCacheService } from '../ai/services/upsell-cache.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { CartService } from '../cart/cart.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { HappyHourService } from '../happy-hour/happy-hour.service';
import { CategoriesService } from '../menu/services/categories.service';
import { MenuItemsService } from '../menu/services/menu-items.service';
import { OrdersService } from './orders.service';
import { SETUP_TIMEOUT_MS } from '../../../test/setup-timeout';

const run = Date.now().toString(36);

describe.skipIf(!hasTestDatabase)('running a venue', () => {
    let prisma: PrismaService;
    let happyHour: HappyHourService;
    let orders: OrdersService;
    let cart: CartService;
    let menuItems: MenuItemsService;
    let categories: CategoriesService;
    let ownerId: string;
    let count = 0;

    async function createVenue(timezone = 'Europe/Kyiv') {
        const slug = `ops-${run}-${count++}`;
        const tenant = await prisma.tenant.create({
            data: {
                name: 'Test',
                slug,
                ownerId,
                settings: { create: { workingHours: {}, timezone } },
                tables: { create: { name: 'T1', capacity: 4 } },
                menuCategories: { create: { name: 'Main' } },
            },
            include: { tables: true, menuCategories: true },
        });
        const categoryId = tenant.menuCategories[0].id;
        const createDish = (name: string, modifiers?: Prisma.ModifierGroupCreateWithoutMenuItemInput[]) =>
            prisma.menuItem.create({
                data: { name, price: 10, tenantId: tenant.id, categoryId, modifiers: { create: modifiers } },
                include: { modifiers: { include: { options: true } } },
            });
        return { slug, tenantId: tenant.id, tableId: tenant.tables[0].id, categoryId, createDish };
    }

    const dish = (menuItemId: string, selectedOptionIds: string[] = []) => ({
        menuItemId,
        quantity: 1,
        guestSessionId: 'guest',
        guestName: 'Ann',
        selectedOptionIds,
    });

    async function order(tableId: string, menuItemId: string) {
        const { data: session } = await cart.addItem(tableId, dish(menuItemId));
        return orders.createOrderFromCart({ cartSessionId: session.id });
    }

    beforeAll(async () => {
        prisma = new PrismaService();
        await prisma.$connect();
        happyHour = new HappyHourService(prisma);
        orders = new OrdersService(prisma, happyHour);
        cart = new CartService(prisma, orders);
        menuItems = new MenuItemsService(prisma, new UpsellCacheService());
        categories = new CategoriesService(prisma, new UpsellCacheService());
        ownerId = (await prisma.user.create({ data: { email: `ops-${run}@example.com` } })).id;
    }, SETUP_TIMEOUT_MS);

    afterEach(() => {
        setSystemTime();
    });
    afterAll(() => prisma.$disconnect());

    it('keeps dishes of another venue out of the cart', async () => {
        const venue = await createVenue();
        const other = await createVenue();
        const mine = await venue.createDish('Soup');
        const foreign = await other.createDish('Pizza');

        await expect(cart.addItem(venue.tableId, dish(foreign.id))).rejects.toThrow('another venue');

        const { data: takeaway } = await cart.createTakeawaySession();
        await cart.addItemForSession(takeaway.id, dish(mine.id));
        await expect(cart.addItemForSession(takeaway.id, dish(foreign.id))).rejects.toThrow('another venue');
    });

    it('does not create an order with dishes of two venues', async () => {
        const venue = await createVenue();
        const other = await createVenue();
        const { data: session } = await cart.addItem(venue.tableId, dish((await venue.createDish('Soup')).id));
        const { selectedOptionIds: _, ...foreign } = dish((await other.createDish('Pizza')).id);
        await prisma.cartItem.create({ data: { ...foreign, cartSessionId: session.id } });

        await expect(orders.createOrderFromCart({ cartSessionId: session.id })).rejects.toThrow('another venue');
    });

    it('enforces required and maximum options', async () => {
        const venue = await createVenue();
        const steak = await venue.createDish('Steak', [
            {
                name: 'Doneness',
                minSelections: 1,
                maxSelections: 1,
                options: { create: [{ name: 'Rare' }, { name: 'Well done' }] },
            },
            { name: 'Empty group', minSelections: 1, maxSelections: 1 },
        ]);
        const [rare, wellDone] = steak.modifiers.find((group) => group.name === 'Doneness')!.options;

        await expect(cart.addItem(venue.tableId, dish(steak.id))).rejects.toThrow('at least 1 in "Doneness"');
        await expect(cart.addItem(venue.tableId, dish(steak.id, [rare.id, wellDone.id]))).rejects.toThrow(
            'at most 1 in "Doneness"',
        );
        expect((await cart.addItem(venue.tableId, dish(steak.id, [rare.id]))).data.items).toHaveLength(1);
    });

    it('deletes a dish nobody ordered, also from open carts', async () => {
        const venue = await createVenue();
        const { id } = await venue.createDish('Soup');
        const { data: session } = await cart.addItem(venue.tableId, dish(id));

        await menuItems.deleteMenuItem(id, ownerId);

        expect(await prisma.menuItem.findUnique({ where: { id } })).toBeNull();
        expect((await cart.getSessionById(session.id)).data.items).toEqual([]);
    });

    it('removes an ordered dish from the menu but not from past orders', async () => {
        const venue = await createVenue();
        const { id } = await venue.createDish('Soup');
        const placed = await order(venue.tableId, id);

        await menuItems.deleteMenuItem(id, ownerId);

        const guestMenu = await categories.getPublicMenuBySlug(venue.slug);
        const ownerMenu = await categories.getCategoriesByTenant(venue.tenantId, ownerId);
        expect(guestMenu.data.categories[0].items).toEqual([]);
        expect((ownerMenu.data[0] as unknown as { items: unknown[] }).items).toEqual([]);
        expect((await orders.getPublicOrderById(placed.id)).items[0].menuItemName).toBe('Soup');
        await expect(cart.addItem(venue.tableId, dish(id))).rejects.toThrow('not found');
        await expect(menuItems.toggleItem(id, ownerId)).rejects.toThrow('not found');
        await expect(menuItems.updateMenuItem(id, { name: 'Back' }, ownerId)).rejects.toThrow('not found');

        const { deadStock } = await new AnalyticsService(prisma).getSalesPerformance(venue.tenantId);
        expect(deadStock).toEqual([]);

        await categories.deleteCategory(venue.categoryId, ownerId);
        expect((await categories.getCategoriesByTenant(venue.tenantId, ownerId)).data).toEqual([]);
        expect((await categories.getPublicMenuBySlug(venue.slug)).data.categories).toEqual([]);
    });

    it('does not turn a discount for a deleted dish into a discount for the whole menu', async () => {
        const venue = await createVenue();
        const soup = await venue.createDish('Soup');
        const rule = await happyHour.createRule(venue.tenantId, {
            name: 'Soup day',
            daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
            startTime: '00:00',
            endTime: '23:59',
            discountType: 'PERCENTAGE',
            discountValue: 50,
            itemIds: [soup.id],
        });

        await menuItems.deleteMenuItem(soup.id, ownerId);

        expect((await prisma.happyHourRule.findUniqueOrThrow({ where: { id: rule.id } })).isActive).toBe(false);
    });

    it('applies happy hours by the clock of the venue', async () => {
        const rule = {
            name: 'Evening',
            daysOfWeek: [4],
            startTime: '16:00',
            endTime: '18:00',
            discountType: 'PERCENTAGE' as const,
            discountValue: 20,
        };
        const kyiv = await createVenue('Europe/Kyiv');
        const newYork = await createVenue('America/New_York');
        await happyHour.createRule(kyiv.tenantId, rule);
        await happyHour.createRule(newYork.tenantId, rule);

        setSystemTime(new Date('2026-12-24T14:30:00Z')); // Thursday 16:30 in Kyiv, 09:30 in New York
        const active = await happyHour.getActiveRulesForTenant(kyiv.tenantId);
        expect(active.map((r) => r.timeZone)).toEqual(['Europe/Kyiv']);
        expect(await happyHour.getActiveRulesForTenant(newYork.tenantId)).toEqual([]);
        expect((await happyHour.getActivePublicRules(newYork.slug))[0].timeZone).toBe('America/New_York');
    });

    it('understands the pickup time by the clock of the venue', async () => {
        const venue = await createVenue();
        const { id } = await venue.createDish('Soup');
        const pickup = async (pickupTime: string) => {
            const { data: session } = await cart.createTakeawaySession();
            await cart.addItemForSession(session.id, dish(id));
            const { pickupAt } = await orders.createOrderFromCart({ cartSessionId: session.id, pickupTime });
            return new Date(pickupAt!).toISOString();
        };

        setSystemTime(new Date('2026-12-24T16:00:00Z')); // 18:00 in Kyiv
        expect(await pickup('19:30')).toBe('2026-12-24T17:30:00.000Z');
        await expect(pickup('10:00')).rejects.toThrow('pickup time');

        setSystemTime(new Date('2026-12-24T21:50:00Z')); // 23:50 in Kyiv
        expect(await pickup('00:30')).toBe('2026-12-24T22:30:00.000Z');
    });

    it('shows the kitchen the pickup time and the name of a takeaway guest', async () => {
        const venue = await createVenue();
        await prisma.order.create({
            data: {
                tenantId: venue.tenantId,
                totalAmount: 10,
                isOrderAhead: true,
                customerName: 'Olha',
                pickupAt: new Date('2026-12-24T17:30:00Z'),
            },
        });

        const [active] = await orders.getActiveOrders(venue.tenantId);
        expect(active).toMatchObject({ pickupTime: '19:30', customerName: 'Olha' });
    });

    it('counts days by the clock of the venue', async () => {
        const venue = await createVenue();
        const createOrder = (createdAt: string, totalAmount: number) =>
            prisma.order.create({
                data: { tenantId: venue.tenantId, totalAmount, status: 'delivered', createdAt: new Date(createdAt) },
            });
        await createOrder('2026-12-23T21:30:00Z', 5); // December 23, 23:30 in Kyiv
        await createOrder('2026-12-23T22:30:00Z', 7); // December 24, 00:30 in Kyiv
        setSystemTime(new Date('2026-12-24T10:00:00Z'));

        const day = { startDate: '2026-12-23', endDate: '2026-12-23' };
        const analytics = new AnalyticsService(prisma);
        const { timeline } = await analytics.getOverviewMetrics(venue.tenantId);
        const ofDay = await analytics.getOverviewMetrics(venue.tenantId, day.startDate, day.endDate);
        const history = await orders.getOrderHistory(venue.tenantId, { ...day, limit: 50 });

        expect((await new DashboardService(prisma).getToday(venue.tenantId)).revenueToday).toBe(7);
        expect(timeline).toHaveLength(7);
        expect(timeline.slice(-2)).toEqual([
            { date: '2026-12-23', revenue: 5, orders: 1 },
            { date: '2026-12-24', revenue: 7, orders: 1 },
        ]);
        expect(ofDay.totalRevenue).toBe(5);
        expect(ofDay.timeline).toEqual([{ date: '2026-12-23', revenue: 5, orders: 1 }]);
        expect(history.map((o) => Number(o.totalAmount))).toEqual([5]);
        expect(await analytics.exportOrdersToCsv(venue.tenantId, day.startDate, day.endDate)).toContain(
            '2026-12-23 23:30:00',
        );
    });
});
