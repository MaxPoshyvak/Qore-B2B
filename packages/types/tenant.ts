import type { Tenant, TenantSettings, TenantTheme } from '@my-app/database';
import type { ThemeConfig } from './theme';

/**
 * Tenant as returned to its owner by `GET /tenants/by-slug/:slug`. Contains private
 * data (KDS credentials, billing ids), so it must never be used for a public endpoint.
 */
export type OwnerTenantResponse = Tenant & {
    settings: TenantSettings | null;
    activeTheme?: (TenantTheme & { themeConfig: ThemeConfig | unknown }) | null;
};

/** Settings any guest may see. New columns stay private until they are listed here. */
export type PublicTenantSettings = Pick<
    TenantSettings,
    | 'description'
    | 'logoUrl'
    | 'coverUrl'
    | 'phone'
    | 'address'
    | 'instagramUrl'
    | 'googleMapsUrl'
    | 'currency'
    | 'timezone'
    | 'workingHours'
    | 'wifiSsid'
    | 'wifiPassword'
    | 'reservationStepMinutes'
    | 'minReservationTime'
    | 'maxGuestsPerReservation'
>;

/**
 * Tenant as returned by the public, unauthenticated `GET /tenants/public/:slug`
 * endpoint: only what the B2C venue page renders (hours, Wi-Fi, location, theme).
 */
export type PublicTenantResponse = Pick<Tenant, 'id' | 'name' | 'slug' | 'subscriptionPlan'> & {
    settings: PublicTenantSettings | null;
    activeTheme?: (Pick<TenantTheme, 'id'> & { themeConfig: ThemeConfig | unknown }) | null;
};

/**
 * System, static, and framework routes that cannot be claimed as a tenant slug.
 */
export const RESERVED_SLUGS = [
    'about',
    'admin',
    'api',
    'auth',
    'billing',
    'contact',
    'dashboard',
    'faq',
    'favicon.ico',
    'forgot-password',
    'help',
    'icon.svg',
    'kds',
    'login',
    'manifest.json',
    'onboarding',
    'pricing',
    'privacy',
    'register',
    'reset-password',
    'robots.txt',
    'settings',
    'sitemap.xml',
    'static',
    'status',
    'support',
    't',
    'terms',
    'verify-email',
] as const;

export type ReservedSlug = (typeof RESERVED_SLUGS)[number];

export const RESERVED_SLUGS_SET: ReadonlySet<string> = new Set<string>(RESERVED_SLUGS);

export function isReservedSlug(slug?: string | null): boolean {
    if (!slug) return false;
    return RESERVED_SLUGS_SET.has(slug.trim().toLowerCase());
}
