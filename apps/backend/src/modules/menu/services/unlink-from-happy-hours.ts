import type { Prisma } from '@my-app/database';

/**
 * Unlinks a removed dish or category from happy hours. A rule without any links applies to
 * the whole menu, so a rule that loses its last link is switched off instead.
 */
export async function unlinkFromHappyHours(
    tx: Prisma.TransactionClient,
    target: { itemId: string } | { categoryId: string },
): Promise<void> {
    const link =
        'itemId' in target
            ? { items: { some: { id: target.itemId } } }
            : { categories: { some: { id: target.categoryId } } };
    const rules = await tx.happyHourRule.findMany({
        where: link,
        select: { id: true, _count: { select: { items: true, categories: true } } },
    });

    for (const rule of rules) {
        const isLastLink = rule._count.items + rule._count.categories === 1;
        await tx.happyHourRule.update({
            where: { id: rule.id },
            data: {
                ...('itemId' in target
                    ? { items: { disconnect: { id: target.itemId } } }
                    : { categories: { disconnect: { id: target.categoryId } } }),
                ...(isLastLink && { isActive: false }),
            },
        });
    }
}
