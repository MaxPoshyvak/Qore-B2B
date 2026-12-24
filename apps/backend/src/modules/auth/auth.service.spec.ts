import '../../../test/test-env';
import 'reflect-metadata';
import { beforeEach, describe, expect, it } from 'bun:test';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';

const CODE = '123456';

function setup(overrides: Record<string, unknown> = {}) {
    const user: Record<string, unknown> = {
        id: 'user-1',
        email: 'owner@example.com',
        name: 'Owner',
        image: null,
        isEmailVerified: false,
        emailVerifyOtp: CODE,
        emailVerifyToken: 'link-token',
        emailVerifyExpiresAt: new Date(Date.now() + 60_000),
        ...overrides,
    };
    const prisma = {
        user: {
            findUnique: async () => user,
            update: async ({ data }: { data: Record<string, unknown> }) => Object.assign(user, data),
        },
    };
    const service = new AuthService(prisma as never, new JwtService({}), {} as never);
    return { service, user };
}

describe('AuthService.verifyOtp', () => {
    let verified: ReturnType<typeof setup>;

    beforeEach(() => {
        verified = setup({
            isEmailVerified: true,
            emailVerifyOtp: null,
            emailVerifyToken: null,
            emailVerifyExpiresAt: null,
        });
    });

    it('never issues tokens for an already verified account', async () => {
        await expect(verified.service.verifyOtp({ email: 'owner@example.com', code: '000000' })).rejects.toThrow(
            'already verified',
        );
    });

    it('refuses a verified account even when a stale code matches', async () => {
        verified.user.emailVerifyOtp = CODE;
        verified.user.emailVerifyExpiresAt = new Date(Date.now() + 60_000);

        await expect(verified.service.verifyOtp({ email: 'owner@example.com', code: CODE })).rejects.toThrow();
    });

    it('rejects a wrong code for an unverified account', async () => {
        const { service, user } = setup();

        await expect(service.verifyOtp({ email: 'owner@example.com', code: '000000' })).rejects.toThrow(
            'Invalid verification code',
        );
        expect(user.isEmailVerified).toBe(false);
    });

    it('rejects an expired code', async () => {
        const { service } = setup({ emailVerifyExpiresAt: new Date(Date.now() - 1_000) });

        await expect(service.verifyOtp({ email: 'owner@example.com', code: CODE })).rejects.toThrow('expired');
    });

    it('verifies the account and issues tokens for the right code', async () => {
        const { service, user } = setup();

        const result = await service.verifyOtp({ email: 'owner@example.com', code: CODE });

        expect(result.data.accessToken).toBeTruthy();
        expect(user.isEmailVerified).toBe(true);
        expect(user.emailVerifyOtp).toBeNull();
    });
});
