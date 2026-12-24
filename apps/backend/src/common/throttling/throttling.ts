import { Throttle, ThrottlerModuleOptions } from '@nestjs/throttler';

const MINUTE_MS = 60_000;

/** Limits count per route. `ip` is a second, looser counter used by `AccountThrottle`. */
export const THROTTLER_OPTIONS: ThrottlerModuleOptions = [
    { name: 'default', ttl: MINUTE_MS, limit: 120 },
    { name: 'ip', ttl: MINUTE_MS, limit: 3000 },
];

/** Express puts the real client address into `req.ip` once `trust proxy` is set. */
export function getAccountTracker(req: Record<string, any>): string {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `${req.ip}|${email}`;
}

/**
 * For sign-in routes: a strict limit per address and account, and a looser one per address.
 * NextAuth signs users in from the web server, so one address can stand for many people.
 */
export const AccountThrottle = (limit: number) =>
    Throttle({
        default: { limit, ttl: MINUTE_MS, getTracker: getAccountTracker },
        ip: { limit: limit * 12, ttl: MINUTE_MS },
    });

/**
 * For routes that guests load or poll. Everyone on the venue's Wi-Fi shares one address,
 * and the web server also loads these pages for all visitors.
 */
export const SharedNetworkThrottle = () => Throttle({ default: { limit: 1500, ttl: MINUTE_MS } });
