import '../../../test/test-env';
import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { BillingService } from './billing.service';

type Subscription = { status: string; price?: string; metadataPlan?: string };

function setup({ status, price = 'price_test_pro', metadataPlan = 'pro' }: Subscription, tenantOverrides = {}) {
    const tenant: Record<string, unknown> = {
        id: 'tenant-1',
        ownerId: 'owner-1',
        subscriptionPlan: 'free',
        subscriptionStatus: 'canceled',
        ...tenantOverrides,
    };
    const subscription = {
        id: 'sub_1',
        status,
        cancel_at_period_end: false,
        items: { data: [{ price: { id: price }, current_period_end: 1_900_000_000 }] },
    };
    const session = {
        id: 'cs_1',
        status: 'complete',
        payment_status: 'paid',
        customer: 'cus_1',
        subscription,
        metadata: { tenantId: 'tenant-1', plan: metadataPlan },
    };
    const service = new BillingService({
        tenant: {
            findUnique: async () => tenant,
            findFirst: async () => tenant,
            update: async ({ data }: { data: object }) => Object.assign(tenant, data),
        },
    } as never);
    const send = (type: string, object: unknown) => {
        (service as any).stripe = {
            webhooks: { constructEvent: () => ({ type, data: { object } }) },
            subscriptions: { retrieve: async () => subscription },
            checkout: { sessions: { retrieve: async () => session } },
        };
        return service.handleWebhook(Buffer.from(''), 'signature');
    };
    (service as any).stripe = { checkout: { sessions: { retrieve: async () => session } } };
    return { service, tenant, subscription, session, send };
}

const verify = (service: BillingService) => service.verifySession('tenant-1', 'cs_1', 'owner-1');

describe('BillingService paid plan', () => {
    it.each(['canceled', 'unpaid', 'past_due', 'incomplete_expired'])(
        'does not restore the plan from an old checkout when the subscription is %s',
        async (status) => {
            const { service, tenant } = setup({ status });

            await expect(verify(service)).rejects.toThrow('no longer active');
            expect(tenant.subscriptionPlan).toBe('free');
        },
    );

    it('activates the plan for an active subscription', async () => {
        const { service, tenant } = setup({ status: 'active' });

        expect((await verify(service)).data).toEqual({ plan: 'pro', subscriptionStatus: 'active' });
        expect(tenant.subscriptionPlan).toBe('pro');
    });

    it('takes the plan from the paid price, not from old checkout metadata', async () => {
        const { service } = setup({ status: 'active', price: 'price_test_pro', metadataPlan: 'business' });

        expect((await verify(service)).data.plan).toBe('pro');
    });

    it('ignores a late checkout event for an ended subscription', async () => {
        const { send, session, tenant } = setup({ status: 'canceled' });

        await send('checkout.session.completed', session);
        expect(tenant.subscriptionPlan).toBe('free');
    });

    it('drops the plan when the subscription becomes unpaid and restores it once paid', async () => {
        const { send, subscription, tenant } = setup(
            { status: 'unpaid' },
            { subscriptionPlan: 'pro', stripePriceId: 'price_test_pro', subscriptionStatus: 'active' },
        );

        await send('customer.subscription.updated', subscription);
        expect(tenant.subscriptionPlan).toBe('free');

        subscription.status = 'active';
        await send('customer.subscription.updated', subscription);
        expect(tenant).toMatchObject({ subscriptionPlan: 'pro', subscriptionStatus: 'active' });
    });
});
