import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { TenantsService } from './tenants.service';

const PRIVATE_KEYS = [
    'kdsToken',
    'kdsPin',
    'ownerId',
    'stripeCustomerId',
    'stripeSubscriptionId',
    'stripePriceId',
    'subscriptionStatus',
    'subscriptionExpiresAt',
];

const tenantRow = {
    id: 'tenant-1',
    name: 'Venue',
    slug: 'venue',
    subscriptionPlan: 'pro',
    subscriptionStatus: 'active',
    subscriptionExpiresAt: new Date(),
    ownerId: 'owner-1',
    stripeCustomerId: 'cus_1',
    stripeSubscriptionId: 'sub_1',
    stripePriceId: 'price_1',
    settings: {
        id: 'settings-1',
        tenantId: 'tenant-1',
        address: 'Main street',
        wifiSsid: 'Guest',
        wifiPassword: 'welcome',
        currency: 'EUR',
        workingHours: {},
        kdsToken: 'secret-token',
        kdsPin: '1234',
    },
    activeTheme: { id: 'theme-1', tenantId: 'tenant-1', themeConfig: { id: 'x' }, isAiGenerated: false },
};

type Select = Record<string, boolean | { select: Select }>;

/** Applies a Prisma `select` the way the database would; without one every column is returned. */
function project(row: Record<string, any>, select?: Select): Record<string, any> {
    if (!select) return row;
    return Object.fromEntries(
        Object.entries(select)
            .filter(([, value]) => value)
            .map(([key, value]) => [
                key,
                typeof value === 'object' && row[key] ? project(row[key], value.select) : row[key],
            ]),
    );
}

const service = new TenantsService({
    tenant: { findUnique: async (args: { select?: Select }) => project(tenantRow, args.select) },
} as never);

describe('TenantsService.getPublicTenantBySlug', () => {
    it('never exposes kitchen, owner or billing data', async () => {
        const json = JSON.stringify(await service.getPublicTenantBySlug('venue'));

        for (const key of PRIVATE_KEYS) expect(json).not.toContain(`"${key}"`);
        expect(json).not.toContain('secret-token');
    });

    it('still returns everything the public venue page renders', async () => {
        const { data } = await service.getPublicTenantBySlug('venue');

        expect(data).toMatchObject({
            id: 'tenant-1',
            name: 'Venue',
            slug: 'venue',
            settings: { address: 'Main street', wifiSsid: 'Guest', wifiPassword: 'welcome', currency: 'EUR' },
            activeTheme: { themeConfig: { id: 'x' } },
        });
    });
});

describe('TenantsService.getTenantBySlug', () => {
    it('keeps the KDS credentials for the owner', async () => {
        const { data } = await service.getTenantBySlug('venue', 'owner-1');

        expect(data.settings?.kdsToken).toBe('secret-token');
    });
});
