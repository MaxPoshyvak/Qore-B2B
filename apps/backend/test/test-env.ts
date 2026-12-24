/**
 * Import this first in any spec that loads `config/env`.
 * Always overrides the real `.env`, so tests can never reach a real database or service.
 */
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (testDatabaseUrl && !['localhost', '127.0.0.1'].includes(new URL(testDatabaseUrl).hostname)) {
    throw new Error('TEST_DATABASE_URL must point to a local throwaway database');
}

/** Specs named `*.db.spec.ts` need a real PostgreSQL and are skipped without TEST_DATABASE_URL. */
export const hasTestDatabase = Boolean(testDatabaseUrl);

Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: testDatabaseUrl ?? 'postgresql://test:test@127.0.0.1:1/test',
    DIRECT_URL: testDatabaseUrl ?? 'postgresql://test:test@127.0.0.1:1/test',
    JWT_SECRET: 'test-only-secret-0123456789abcdefghij',
    FRONTEND_URL: 'http://localhost:3000',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1',
    SMTP_USER: 'test',
    SMTP_PASS: 'test',
    CLOUDINARY_API_SECRET: 'test-cloudinary-secret',
    CLOUDINARY_API_KEY: 'test-cloudinary-key',
    CLOUDINARY_CLOUD_NAME: 'test',
    OPENROUTER_API_KEY: 'test',
    STRIPE_SECRET_KEY: 'sk_test_placeholder',
    STRIPE_PRO_PRICE_ID: 'price_test_pro',
    STRIPE_BUSINESS_PRICE_ID: 'price_test_business',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_placeholder',
});
