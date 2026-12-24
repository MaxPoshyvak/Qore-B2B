import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/modules/prisma/prisma.service';
import { UpsellCacheService } from 'src/modules/ai/services/upsell-cache.service';
import { DEFAULT_TIME_ZONE, SuccessResponse } from '@my-app/types';
import { MenuCategory } from '@my-app/database';
import { unlinkFromHappyHours } from './unlink-from-happy-hours';
import type { CreateCategoryDTO, PublicMenuResponseDTO, UpdateCategoryDTO } from '@my-app/types';

@Injectable()
export class CategoriesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly upsellCacheService: UpsellCacheService,
    ) {}

    private async invalidateTenantUpsellCache(tenantId: string) {
        const tenant = await this.prisma.tenant.findUnique({
            where: { id: tenantId },
            select: { slug: true },
        });
        if (tenant?.slug) {
            this.upsellCacheService.invalidateVenue(tenant.slug);
        }
    }

    private async assertOwnsTenant(tenantId: string, userId: string) {
        const tenant = await this.prisma.tenant.findUnique({
            where: { id: tenantId },
            select: { ownerId: true },
        });

        if (!tenant || tenant.ownerId !== userId) {
            throw new ForbiddenException('Access denied to this venue');
        }
    }

    async createCategory(dto: CreateCategoryDTO, userId: string): Promise<SuccessResponse<MenuCategory>> {
        await this.assertOwnsTenant(dto.tenantId, userId);

        const result = await this.prisma.menuCategory.create({
            data: { name: dto.name, tenantId: dto.tenantId },
        });

        await this.invalidateTenantUpsellCache(dto.tenantId);

        return { success: true, data: result };
    }

    async getCategoriesByTenant(tenantId: string, userId: string): Promise<SuccessResponse<MenuCategory[]>> {
        await this.assertOwnsTenant(tenantId, userId);

        const result = await this.prisma.menuCategory.findMany({
            where: { tenantId, deletedAt: null },
            orderBy: { sortOrder: 'asc' },
            include: {
                items: {
                    where: { deletedAt: null },
                    orderBy: { sortOrder: 'asc' },
                    // Модифікатори потрібні дашборду, щоб форма редагування
                    // страви була одразу заповнена наявними групами.
                    include: {
                        modifiers: {
                            orderBy: { sortOrder: 'asc' },
                            include: { options: { orderBy: { sortOrder: 'asc' } } },
                        },
                    },
                },
            },
        });

        return { success: true, data: result };
    }

    async updateCategory(id: string, dto: UpdateCategoryDTO, userId: string): Promise<SuccessResponse<MenuCategory>> {
        const existing = await this.prisma.menuCategory.findUnique({
            where: { id, deletedAt: null },
            select: { tenantId: true },
        });
        if (!existing) throw new NotFoundException('Category not found');
        await this.assertOwnsTenant(existing.tenantId, userId);

        const result = await this.prisma.menuCategory.update({
            where: { id },
            data: { name: dto.name },
        });

        await this.invalidateTenantUpsellCache(existing.tenantId);

        return { success: true, data: result };
    }

    async deleteCategory(id: string, userId: string): Promise<SuccessResponse<MenuCategory>> {
        const existing = await this.prisma.menuCategory.findUnique({
            where: { id, deletedAt: null },
            select: { tenantId: true },
        });
        if (!existing) throw new NotFoundException('Category not found');
        await this.assertOwnsTenant(existing.tenantId, userId);

        const itemsCount = await this.prisma.menuItem.count({
            where: { categoryId: id, deletedAt: null },
        });
        if (itemsCount > 0) {
            throw new BadRequestException(
                'Cannot delete category that still contains menu items. Please remove or move items first.',
            );
        }

        const result = await this.prisma.$transaction(async (tx) => {
            await unlinkFromHappyHours(tx, { categoryId: id });

            // Dishes kept for past orders still need their category.
            const removedDish = await tx.menuItem.findFirst({ where: { categoryId: id }, select: { id: true } });
            if (removedDish) {
                return tx.menuCategory.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
            }
            return tx.menuCategory.delete({ where: { id } });
        });

        await this.invalidateTenantUpsellCache(existing.tenantId);

        return { success: true, data: result };
    }

    /**
     * Read-only, auth-free menu for venue guests, resolved by `slug`.
     *
     * Differs from `getCategoriesByTenant` in two ways: no owner check, and
     * NOT-available items are still returned (Prisma `isActive` ← write contract
     * `isAvailable`) so the guest UI can grey them out as "Sold out" rather than
     * hiding them. Empty categories are kept too — фронтенд сам вирішує, що рендерити.
     */
    async getPublicMenuBySlug(slug: string): Promise<SuccessResponse<PublicMenuResponseDTO>> {
        if (!slug || typeof slug !== 'string') {
            throw new NotFoundException('Venue not found');
        }

        const tenant = await this.prisma.tenant.findFirst({
            where: { slug },
            include: { settings: true, activeTheme: true },
        });

        if (!tenant) throw new NotFoundException('Venue not found');

        // Усі категорії та позиції повертаються гостю незалежно від `isActive`:
        // неактивні страви фронтенд покаже як "Sold out", а не сховає.
        const categories = await this.prisma.menuCategory.findMany({
            where: { tenantId: tenant.id, deletedAt: null },
            orderBy: { sortOrder: 'asc' },
            include: {
                items: {
                    // Never show a dish another venue managed to attach to this category.
                    where: { tenantId: tenant.id, deletedAt: null },
                    orderBy: { sortOrder: 'asc' },
                    // Модифікатори потрібні гостю, щоб зібрати страву у
                    // GuestItemModal (розмір, топінги тощо) перед додаванням.
                    include: {
                        modifiers: {
                            orderBy: { sortOrder: 'asc' },
                            include: { options: { orderBy: { sortOrder: 'asc' } } },
                        },
                    },
                },
            },
        });

        const result: PublicMenuResponseDTO = {
            venue: {
                id: tenant.id,
                name: tenant.name,
                slug: tenant.slug,
                // Profile fields live on `TenantSettings` (1-to-1), not `Tenant`.
                description: tenant.settings?.description ?? null,
                logoUrl: tenant.settings?.logoUrl ?? null,
                coverUrl: tenant.settings?.coverUrl ?? null,
                currency: tenant.settings?.currency ?? 'USD',
                workingHours: tenant.settings?.workingHours ?? undefined,
                timezone: tenant.settings?.timezone ?? DEFAULT_TIME_ZONE,
                subscriptionPlan: tenant.subscriptionPlan,
                activeTheme: tenant.activeTheme ?? null,
            },
            categories: categories.map((category) => ({
                ...category,
                // Decimal columns serialize to strings over the wire.
                items: category.items.map((item) => ({
                    ...item,
                    price: item.price.toString(),
                    happyHourPrice: item.happyHourPrice?.toString() ?? null,
                    modifiers: item.modifiers.map((group) => ({
                        ...group,
                        options: group.options.map((option) => ({
                            ...option,
                            priceAdjustment: option.priceAdjustment.toString(),
                        })),
                    })),
                })),
            })),
        };

        return { success: true, data: result };
    }
}
