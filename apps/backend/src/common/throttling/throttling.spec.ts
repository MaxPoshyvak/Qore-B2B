import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Controller, Module, Post } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccountThrottle, THROTTLER_OPTIONS } from './throttling';
import { SETUP_TIMEOUT_MS } from '../../../test/setup-timeout';

@Controller()
class LoginController {
    @Post('login')
    @AccountThrottle(5)
    login() {
        return {};
    }
}

@Module({
    imports: [ThrottlerModule.forRoot(THROTTLER_OPTIONS)],
    controllers: [LoginController],
    providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class TestModule {}

describe('sign-in rate limit behind one proxy', () => {
    let app: NestExpressApplication;
    let url: string;

    beforeAll(async () => {
        app = await NestFactory.create<NestExpressApplication>(TestModule, { logger: false });
        app.set('trust proxy', 1);
        await app.listen(0, '127.0.0.1');
        url = `http://127.0.0.1:${app.getHttpServer().address().port}/login`;
    }, SETUP_TIMEOUT_MS);

    afterAll(() => app.close());

    async function login(email: string, forwardedFor: string) {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': forwardedFor },
            body: JSON.stringify({ email }),
        });
        return response.status;
    }

    it('blocks repeated attempts on one account without blocking other people', async () => {
        for (let i = 0; i < 5; i++) expect(await login('a@example.com', '10.0.0.1')).toBe(201);

        expect(await login('A@example.com ', '10.0.0.1')).toBe(429);
        expect(await login('b@example.com', '10.0.0.1')).toBe(201);
        expect(await login('a@example.com', '10.0.0.2')).toBe(201);
    });

    it('does not let a client fake its address', async () => {
        for (let i = 0; i < 5; i++) await login('c@example.com', `1.1.1.${i}, 10.0.0.3`);

        expect(await login('c@example.com', '9.9.9.9, 10.0.0.3')).toBe(429);
    });

    it('limits one address that tries many accounts', async () => {
        for (let i = 0; i < 60; i++) await login(`user${i}@example.com`, '10.0.0.4');

        expect(await login('last@example.com', '10.0.0.4')).toBe(429);
    });
});
