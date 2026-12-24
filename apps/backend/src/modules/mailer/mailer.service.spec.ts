import '../../../test/test-env';
import 'reflect-metadata';
import { expect, it } from 'bun:test';
import { MailerService } from './mailer.service';

it('never writes codes, links or addresses to the logs', async () => {
    const mailer = new MailerService();
    const logs: unknown[] = [];
    const record = (...args: unknown[]) => logs.push(...args);
    (mailer as any).logger = { log: record, error: record };

    for (const sendMail of [async () => ({}), async () => Promise.reject(new Error('SMTP is down'))]) {
        (mailer as any).transporter = { sendMail };
        await mailer.sendVerificationEmail({
            email: 'guest@example.com',
            name: 'Guest',
            otp: '482913',
            magicLink: 'https://qore.test/link-secret',
        });
        await mailer.sendPasswordResetEmail({
            email: 'guest@example.com',
            name: 'Guest',
            resetLink: 'https://qore.test/reset-secret',
        });
    }

    expect(logs).toHaveLength(4);
    expect(logs.join(' ')).not.toMatch(/482913|secret|guest@example/);
});
