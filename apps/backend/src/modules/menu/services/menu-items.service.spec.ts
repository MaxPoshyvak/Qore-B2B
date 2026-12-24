import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import type { CreateMenuItemDTO } from '@my-app/types';
import { MenuItemsService } from './menu-items.service';
import { CategoriesService } from './categories.service';

const categories = [
    { id: 'own-category', tenantId: 'own' },
    { id: 'victim-category', tenantId: 'victim' },
];

function setup() {
    const writes: unknown[] = [];
    const record = async (args: unknown) => {
        writes.push(args);
        return { id: 'item-1' };
    };
    const prisma = {
        tenant: { findUnique: async () => ({ ownerId: 'owner-1', slug: 'own' }) },
        menuCategory: {
            findFirst: async ({ where }: { where: { id: string; tenantId: string } }) =>
                categories.find((c) => c.id === where.id && c.tenantId === where.tenantId) ?? null,
        },
        menuItem: {
            create: record,
            update: record,
            findUnique: async () => ({ tenantId: 'own' }),
            findUniqueOrThrow: async () => ({ id: 'item-1' }),
        },
        $transaction: async (run: (tx: unknown) => unknown) => run(prisma),
    };
    const service = new MenuItemsService(prisma as never, { invalidateVenue: () => undefined } as never);
    return { service, writes };
}

const dish = (categoryId: string) =>
    ({
        tenantId: 'own',
        categoryId,
        name: 'Dish',
        price: 5,
        isAvailable: true,
        allergens: [],
        tags: [],
        modifiers: [],
    }) as unknown as CreateMenuItemDTO;

describe('MenuItemsService category ownership', () => {
    it("rejects creating a dish in another venue's category", async () => {
        const { service, writes } = setup();

        await expect(service.createMenuItem(dish('victim-category'), 'owner-1')).rejects.toThrow('Category not found');
        expect(writes).toHaveLength(0);
    });

    it("rejects moving a dish into another venue's category", async () => {
        const { service, writes } = setup();

        await expect(
            service.updateMenuItem('item-1', { categoryId: 'victim-category' } as never, 'owner-1'),
        ).rejects.toThrow('Category not found');
        expect(writes).toHaveLength(0);
    });

    it('allows creating and moving inside the own venue', async () => {
        const { service, writes } = setup();

        await service.createMenuItem(dish('own-category'), 'owner-1');
        await service.updateMenuItem('item-1', { categoryId: 'own-category' } as never, 'owner-1');
        expect(writes).toHaveLength(2);
    });

    it('allows an update that does not touch the category', async () => {
        const { service, writes } = setup();

        await service.updateMenuItem('item-1', { name: 'New name' } as never, 'owner-1');
        expect(writes).toHaveLength(1);
    });
});

describe('CategoriesService.getPublicMenuBySlug', () => {
    it('only asks for dishes that belong to the venue itself', async () => {
        let itemsWhere: unknown;
        const service = new CategoriesService(
            {
                tenant: { findFirst: async () => ({ id: 'own', name: 'Own', slug: 'own' }) },
                menuCategory: {
                    findMany: async (args: { include: { items: { where?: unknown } } }) => {
                        itemsWhere = args.include.items.where;
                        return [];
                    },
                },
            } as never,
            {} as never,
        );

        await service.getPublicMenuBySlug('own');
        expect(itemsWhere).toEqual({ tenantId: 'own', deletedAt: null });
    });
});
