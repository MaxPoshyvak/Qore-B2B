import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, CartItem } from '@my-app/database';
import { PrismaService } from 'src/modules/prisma/prisma.service';
import {
    AddCartItemDto,
    SuccessResponse,
    UpdateCartItemDto,
    buildCartItemConfigKey,
    getModifierSelectionError,
    parseSelectedModifiers,
    type SelectedModifier,
} from '@my-app/types';
import { OrdersService } from 'src/modules/orders/orders.service';

export type CartSessionWithItems = Prisma.CartSessionGetPayload<{
    include: { items: { include: { menuItem: true } } };
}>;

@Injectable()
export class CartService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly orderService: OrdersService,
    ) {}

    /**
     * Resolves the cart session for a table.
     * - When `reopen` is false (read path), returns the latest session — even a
     *   closed one — so the client can detect a completed order. Creates one only
     *   if the table has never had a session.
     * - When `reopen` is true (mutations), ensures an ACTIVE session exists,
     *   reopening a fresh one if the previous order was already placed.
     * Verifies the table exists first so we never hit a FK violation.
     */
    private async resolveActiveSession(tableId: string, reopen = false): Promise<CartSessionWithItems> {
        const table = await this.prisma.table.findUnique({
            where: { id: tableId },
            select: { id: true },
        });
        if (!table) {
            throw new NotFoundException('Table not found');
        }

        const active = await this.prisma.cartSession.findFirst({
            where: { tableId, isActive: true },
            // Deterministic pick: if two guests reopened the table at the same instant,
            // every client must converge on the very same session.
            orderBy: { createdAt: 'asc' },
            include: { items: { include: { menuItem: true } } },
        });
        if (active) return active;

        if (!reopen) {
            const latest = await this.prisma.cartSession.findFirst({
                where: { tableId },
                orderBy: { createdAt: 'desc' },
                include: { items: { include: { menuItem: true } } },
            });
            if (latest) return latest;
        }

        return this.prisma.cartSession.create({
            data: { tableId },
            include: { items: { include: { menuItem: true } } },
        });
    }

    async getSessionForTable(tableId: string): Promise<SuccessResponse<CartSessionWithItems>> {
        const session = await this.resolveActiveSession(tableId);
        return { success: true, data: session };
    }

    /**
     * "Start a new order" from the guest UI: guarantees an ACTIVE (empty) session for
     * the table. Needed because the read path deliberately keeps returning the last
     * CLOSED session so every guest can see the "order placed" confirmation — without
     * this, nothing would ever flip the table back into an orderable state until
     * someone added an item.
     */
    async startNewSessionForTable(tableId: string): Promise<SuccessResponse<CartSessionWithItems>> {
        const session = await this.resolveActiveSession(tableId, true);
        return { success: true, data: session };
    }

    async getSessionById(sessionId: string): Promise<SuccessResponse<CartSessionWithItems>> {
        const session = await this.prisma.cartSession.findUnique({
            where: { id: sessionId },
            include: { items: { include: { menuItem: true } } },
        });
        if (!session) {
            throw new NotFoundException('Cart session not found');
        }
        return { success: true, data: session };
    }

    async createTakeawaySession(): Promise<SuccessResponse<CartSessionWithItems>> {
        const session = await this.prisma.cartSession.create({
            data: { isTakeaway: true },
            include: { items: { include: { menuItem: true } } },
        });
        return { success: true, data: session };
    }

    /**
     * Збирає довірений знімок модифікаторів з БД за переданими ID.
     *
     * Клієнт надсилає ЛИШЕ ідентифікатори: назви та надбавки читаємо з
     * `ModifierOption`, тож підмінити ціну з фронтенду неможливо. Опція, що не
     * належить цій страві, — привід відхилити запит, а не тихо її проігнорувати.
     * Обов'язкові групи та ліміти вибору теж перевіряємо тут, а не лише в меню гостя.
     */
    private async buildModifierSnapshot(
        menuItemId: string,
        optionIds: string[],
    ): Promise<SelectedModifier[]> {
        // Дедуплікація: подвійний тап по опції не має подвоювати надбавку.
        const uniqueIds = Array.from(new Set(optionIds));

        try {
            const groups = await this.prisma.modifierGroup.findMany({
                where: { menuItemId },
                orderBy: { sortOrder: 'asc' },
                include: { options: { orderBy: { sortOrder: 'asc' } } },
            });

            // Стабільний порядок (група → опція), щоб знімок був детермінованим.
            const options = groups.flatMap((group) => group.options).filter((option) => uniqueIds.includes(option.id));
            if (options.length !== uniqueIds.length) {
                throw new BadRequestException('One or more selected options are not available for this item');
            }

            const selectionError = getModifierSelectionError(groups, uniqueIds);
            if (selectionError) throw new BadRequestException(selectionError);

            return options.map((option) => ({
                id: option.id,
                name: option.name,
                priceAdjustment: Number(option.priceAdjustment),
            }));
        } catch (error) {
            /*
             * Таблиці `ModifierOption` ще немає в БД (міграцію не накатано), але
             * опцій гість не обирав — тому силуємося з порожнім знімком, не
             * ламаючи весь додаток у кошик. Якщо ж опції СПРАВДІ були вибрані,
             * а таблиці немає, то це помилка інфраструктури — кидаємо далі.
             */
            if (this.isMissingModifierTable(error)) {
                if (optionIds.length === 0) return [];
                throw new BadRequestException('Modifiers are temporarily unavailable, please try again later');
            }
            throw error;
        }
    }

    /**
     * Розпізнає помилку «таблиця ModifierOption не існує» (Prisma P2021),
     * щоб не плутати її з реальною помилкою запиту.
     */
    private isMissingModifierTable(error: unknown): boolean {
        const code = (error as { code?: string })?.code;
        const message = (error as { message?: string })?.message ?? '';
        return code === 'P2021' || /relation "modifieroption"/i.test(message) || /table ".*modifieroption"/i.test(message);
    }

    /** Shared add-to-cart logic used by both table and takeaway sessions. */
    private async applyAddItem(session: CartSessionWithItems, dto: AddCartItemDto): Promise<CartSessionWithItems> {
        // "86 list" захист: не можна додати страву, вимкнену власником.
        const menuItem = await this.prisma.menuItem.findUnique({
            where: { id: dto.menuItemId },
            select: { isActive: true, tenantId: true, deletedAt: true },
        });
        if (!menuItem || menuItem.deletedAt) {
            throw new NotFoundException('Menu item not found');
        }
        if (!menuItem.isActive) {
            throw new BadRequestException('This item is currently sold out');
        }

        // A takeaway cart has no table, so its first dish decides the venue.
        const tenantId = session.tableId
            ? (await this.prisma.table.findUnique({ where: { id: session.tableId }, select: { tenantId: true } }))?.tenantId
            : session.items[0]?.menuItem.tenantId;
        if (tenantId && tenantId !== menuItem.tenantId) {
            throw new BadRequestException('This dish belongs to another venue');
        }

        const selectedModifiers = await this.buildModifierSnapshot(dto.menuItemId, dto.selectedOptionIds);
        const configKey = buildCartItemConfigKey(
            dto.menuItemId,
            selectedModifiers.map((modifier) => modifier.id),
        );

        /*
         * Пошук по `menuItemId` більше НЕ достатній: латте з мигдалевим молоком
         * і латте без нього — різні позиції. Тому кандидатів фільтруємо в пам'яті
         * за ключем конфігурації (Json-колонку не можна надійно порівняти у SQL).
         */
        const candidates = await this.prisma.cartItem.findMany({
            where: {
                cartSessionId: session.id,
                menuItemId: dto.menuItemId,
                guestSessionId: dto.guestSessionId,
            },
        });

        const existingItem = candidates.find((candidate) => {
            const candidateModifiers = parseSelectedModifiers(candidate.selectedModifiers);
            return (
                buildCartItemConfigKey(
                    candidate.menuItemId,
                    candidateModifiers.map((modifier) => modifier.id),
                ) === configKey
            );
        });

        if (existingItem) {
            await this.prisma.cartItem.update({
                where: { id: existingItem.id },
                data: { quantity: existingItem.quantity + dto.quantity },
            });
        } else {
            await this.prisma.cartItem.create({
                data: {
                    cartSessionId: session.id,
                    menuItemId: dto.menuItemId,
                    quantity: dto.quantity,
                    selectedModifiers,
                    guestSessionId: dto.guestSessionId,
                    guestName: dto.guestName,
                },
            });
        }

        return (await this.prisma.cartSession.findUnique({
            where: { id: session.id },
            include: { items: { include: { menuItem: true } } },
        }))!;
    }

    async addItem(tableId: string, dto: AddCartItemDto): Promise<SuccessResponse<CartSessionWithItems>> {
        const session = await this.resolveActiveSession(tableId, true);
        const updated = await this.applyAddItem(session, dto);
        return { success: true, data: updated };
    }

    async addItemForSession(sessionId: string, dto: AddCartItemDto): Promise<SuccessResponse<CartSessionWithItems>> {
        const session = await this.prisma.cartSession.findUnique({
            where: { id: sessionId },
            include: { items: { include: { menuItem: true } } },
        });
        if (!session) {
            throw new NotFoundException('Cart session not found');
        }
        if (!session.isActive) {
            throw new BadRequestException('This cart session has already been closed');
        }
        const updated = await this.applyAddItem(session, dto);
        return { success: true, data: updated };
    }

    async updateItem(itemId: string, dto: UpdateCartItemDto): Promise<SuccessResponse<CartItem | null>> {
        const item = await this.prisma.cartItem.findUnique({ where: { id: itemId } });
        if (!item) {
            throw new NotFoundException('Cart item not found');
        }
        if (item.guestSessionId !== dto.guestSessionId) {
            throw new ForbiddenException('You can only modify your own items');
        }

        // Quantity 0 means "remove this item from the shared cart".
        if (dto.quantity === 0) {
            const deleted = await this.prisma.cartItem.delete({ where: { id: itemId } });
            return { success: true, data: deleted };
        }

        const updated = await this.prisma.cartItem.update({
            where: { id: itemId },
            data: { quantity: dto.quantity },
        });
        return { success: true, data: updated };
    }

    async removeItem(itemId: string, guestSessionId: string): Promise<SuccessResponse<CartItem>> {
        const item = await this.prisma.cartItem.findUnique({ where: { id: itemId } });
        if (!item) {
            throw new NotFoundException('Cart item not found');
        }
        if (item.guestSessionId !== guestSessionId) {
            throw new ForbiddenException('You can only modify your own items');
        }

        const deleted = await this.prisma.cartItem.delete({ where: { id: itemId } });
        return { success: true, data: deleted };
    }

    async clearTable(tableId: string): Promise<SuccessResponse<{ cleared: number }>> {
        const session = await this.prisma.cartSession.findFirst({
            where: { tableId, isActive: true },
            select: { id: true },
        });
        if (!session) {
            return { success: true, data: { cleared: 0 } };
        }

        const { count } = await this.prisma.cartItem.deleteMany({
            where: { cartSessionId: session.id },
        });
        return { success: true, data: { cleared: count } };
    }

    async toggleReady(tableId: string, guestSessionId: string): Promise<SuccessResponse<CartSessionWithItems>> {
        const session = await this.resolveActiveSession(tableId, false);

        // Order already placed — nothing left to toggle.
        if (!session.isActive) {
            return { success: true, data: session };
        }

        // Guests often confirm at the same moment, so the list is changed under a row lock:
        // a plain read-then-write would drop some confirmations.
        const isEveryoneReady = await this.prisma.$transaction(async (tx) => {
            const [locked] = await tx.$queryRaw<{ isActive: boolean; confirmedGuests: string[] | null }[]>`
                SELECT "isActive", "confirmedGuests" FROM "CartSession" WHERE "id" = ${session.id} FOR UPDATE
            `;
            if (!locked?.isActive) return false;

            const confirmed = locked.confirmedGuests ?? [];
            const isNowConfirmed = !confirmed.includes(guestSessionId);
            const confirmedGuests = isNowConfirmed
                ? [...confirmed, guestSessionId]
                : confirmed.filter((id) => id !== guestSessionId);

            await tx.cartSession.update({ where: { id: session.id }, data: { confirmedGuests } });

            // Completion check only when a guest *adds* their confirmation.
            if (!isNowConfirmed) return false;

            const items = await tx.cartItem.findMany({
                where: { cartSessionId: session.id },
                select: { guestSessionId: true },
            });
            return items.length > 0 && items.every((item) => confirmedGuests.includes(item.guestSessionId));
        });

        // `id` створеного замовлення — щоб фронтенд міг перенаправити гостя
        // на `/[slug]/order/[id]`. `null`, якщо цей тап ще не «закрив» замовлення.
        let createdOrderId: string | null = null;
        if (isEveryoneReady) {
            try {
                const createdOrder = await this.orderService.createOrderFromCart({ cartSessionId: session.id });
                createdOrderId = createdOrder.id;
            } catch (error) {
                // Take the confirmation back, so the guest can fix the cart and confirm again.
                await this.prisma.$executeRaw`
                    UPDATE "CartSession"
                    SET "confirmedGuests" = array_remove("confirmedGuests", ${guestSessionId})
                    WHERE "id" = ${session.id} AND "isActive" = true
                `;
                throw error;
            }
        }

        const updated = await this.prisma.cartSession.findUniqueOrThrow({
            where: { id: session.id },
            include: { items: { include: { menuItem: true } } },
        });

        // Повертаємо `createdOrderId` окремо — це єдиний надійний момент, коли
        // фронтенд дізнається `id` замовлення (сам `CartSession` його не зберігає).
        return {
            success: true,
            data: { ...updated, createdOrderId } as CartSessionWithItems & { createdOrderId: string | null },
        };
    }
}
