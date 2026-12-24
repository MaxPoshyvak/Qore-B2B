import '../../../test/test-env';
import 'reflect-metadata';
import { beforeEach, describe, expect, it } from 'bun:test';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { AuthTokenPayload } from './auth-token';
import { JwtStrategy } from './jwt.strategy';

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

describe('AuthService sessions', () => {
    const strategy = new JwtStrategy();
    const decode = (token: string) => new JwtService({}).decode(token) as AuthTokenPayload;

    async function login() {
        const context = setup({ isEmailVerified: true, password: await bcrypt.hash('old-password', 4) });
        const { data } = await context.service.login({ email: 'owner@example.com', password: 'old-password' });
        return { ...context, accessToken: data.accessToken, refreshToken: data.refreshToken };
    }

    it('accepts only access tokens as a login', async () => {
        const { accessToken, refreshToken } = await login();

        expect(await strategy.validate(decode(accessToken))).toEqual({ id: 'user-1', email: 'owner@example.com' });
        await expect(strategy.validate(decode(refreshToken))).rejects.toThrow();
    });

    it('rejects tokens without a type, such as the platform admin one', async () => {
        await expect(strategy.validate({ sub: 'platform_owner' } as never)).rejects.toThrow();
    });

    it('refreshes with a refresh token only', async () => {
        const { service, accessToken, refreshToken } = await login();

        expect((await service.refreshTokens(refreshToken)).data.accessToken).toBeTruthy();
        await expect(service.refreshTokens(accessToken)).rejects.toThrow('Invalid refresh token');
    });

    it('ends older sessions when the password changes', async () => {
        const { service, user, refreshToken } = await login();
        user.password = await bcrypt.hash('new-password', 4);

        await expect(service.refreshTokens(refreshToken)).rejects.toThrow('Invalid refresh token');
    });
});
