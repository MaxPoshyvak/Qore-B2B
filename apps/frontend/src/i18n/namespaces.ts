/** Texts of the root layout. Every segment gets them too, because a nested provider replaces the outer one. */
const SHARED = ['common', 'cookies'] as const;

const PUBLIC_SITE = [...SHARED, 'landing'] as const;

/**
 * Translations each part of the site sends to the browser.
 * `namespaces.test.ts` checks that no page uses a text missing here.
 */
export const SEGMENT_NAMESPACES = {
    shared: SHARED,
    landing: [...PUBLIC_SITE, 'pricing'],
    company: [...PUBLIC_SITE, 'about', 'contact'],
    legal: [...PUBLIC_SITE, 'legal'],
    auth: [...SHARED, 'auth'],
    kds: [...SHARED, 'kds', 'liveOrders'],
    venue: [...SHARED, 'venue', 'publicMenu', 'reservations', 'reviews', 'billing'],
    dashboard: [
        ...SHARED,
        'dashboard',
        'analytics',
        'reviews',
        'menuManagement',
        'happyHour',
        'liveOrders',
        'venue',
        'pricing',
        'tablesFloor',
        'reservations',
        'billing',
    ],
} as const;

export type MessageSegment = keyof typeof SEGMENT_NAMESPACES;
