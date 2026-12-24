import {
    Users,
    SplitSquareHorizontal,
    Timer,
    CircleSlash2,
    Star,
    Palette,
    TrendingUp,
    BarChart3,
    QrCode,
} from 'lucide-react';

import type { ElementType } from 'react';

import { SUPPORTED_LOCALES } from '@my-app/types';

/* ------------------------------------------------------------------ */
/*  Hero facts                                                         */
/* ------------------------------------------------------------------ */

/** Facts about the product itself. Every number here must be true in the code. */
export const HERO_FACTS = [
    { value: SUPPORTED_LOCALES.length, labelKey: 'factLanguages' },
    { value: 3, labelKey: 'factPayments' }, // whole bill, equal shares, own dishes
    { value: 0, labelKey: 'factInstalls' },
] as const;

/* ------------------------------------------------------------------ */
/*  How it works                                                       */
/* ------------------------------------------------------------------ */

export type Step = {
    n: string;
    icon: ElementType;
    title: string;
    desc: string;
};

export const HOW_STEPS: Step[] = [
    {
        n: '01',
        icon: QrCode,
        title: 'Scan the QR',
        desc: 'The menu opens in the browser. No app, no sign-up.',
    },
    {
        n: '02',
        icon: Users,
        title: 'Order together',
        desc: 'Everyone at the table sees one cart and what others add to it.',
    },
    {
        n: '03',
        icon: SplitSquareHorizontal,
        title: 'Split the bill',
        desc: 'Evenly or by chosen items — guests pay themselves, no server needed.',
    },
];

/* ------------------------------------------------------------------ */
/*  Features (bento)                                                   */
/* ------------------------------------------------------------------ */

export type Feature = {
    icon: ElementType;
    title: string;
    desc: string;
    span?: boolean;
    iconType?: 'default' | 'lightning' | 'coffee';
};

export const FEATURES: Feature[] = [
    {
        icon: Users,
        title: 'Live Table Cart',
        desc: 'Several guests at one table see the same menu and one shared cart, updated live.',
        span: true,
    },
    {
        icon: SplitSquareHorizontal,
        title: 'Split Bill',
        desc: 'Evenly or by chosen items — guests settle up themselves, no server needed.',
    },
    {
        icon: Timer,
        title: 'Order-ahead',
        desc: 'Guests order on the way and skip the line the moment they arrive.',
        iconType: 'coffee',
    },
    {
        icon: CircleSlash2,
        title: '86 list',
        desc: 'Turn a dish off in the dashboard: guests see it as sold out and cannot order it.',
    },
    {
        icon: Timer,
        title: 'Happy Hour',
        desc: 'A discount with a live countdown; prices recalculate automatically when it ends.',
        iconType: 'lightning',
    },
    {
        icon: Star,
        title: 'Guest reviews',
        desc: 'Guests rate their visit with stars and a comment. The owner reads the reviews in the dashboard.',
    },
];

/* ------------------------------------------------------------------ */
/*  AI section                                                         */
/* ------------------------------------------------------------------ */

export type AiPill = { icon: ElementType; title: string };

export const AI_PILLS: AiPill[] = [
    { icon: Palette, title: 'Design from a prompt' },
    { icon: TrendingUp, title: 'Upsell in cart' },
    { icon: BarChart3, title: 'AI review summaries' },
];

/* ------------------------------------------------------------------ */
/*  Capabilities marquee                                              */
/* ------------------------------------------------------------------ */

/** Abilities that exist in the product, shown in the moving line under the hero. */
export const CAPABILITIES = [
    'qrMenu',
    'sharedCart',
    'splitBill',
    'stripe',
    'kitchen',
    'reservations',
    'happyHour',
    'venueData',
] as const;

/* ------------------------------------------------------------------ */
/*  Live table ticket events                                          */
/* ------------------------------------------------------------------ */

export type TicketEvent = { guest: string; initials: string; color: string; item: string; price: number };

export const TICKET_EVENTS: TicketEvent[] = [
    { guest: 'Olivia', initials: 'O', color: '#3B82F6', item: 'Cappuccino', price: 4.5 },
    { guest: 'Max', initials: 'M', color: '#8B5CF6', item: 'Almond Croissant', price: 5.5 },
    { guest: 'Dana', initials: 'D', color: '#10B981', item: 'Latte', price: 4.75 },
    { guest: 'Olivia', initials: 'O', color: '#3B82F6', item: 'Cheesecake', price: 6.5 },
    { guest: 'Max', initials: 'M', color: '#8B5CF6', item: 'Americano', price: 3.75 },
];

/* ------------------------------------------------------------------ */
/*  AI demo pairs                                                     */
/* ------------------------------------------------------------------ */

export const AI_DEMO: { q: string; a: string }[] = [
    { q: 'Recommend something spicy, gluten-free', a: 'Shrimp tom yum: it is spicy and has no gluten in its ingredients.' },
    { q: 'What pairs well with a cappuccino?', a: 'An almond croissant. It is on the menu under Bakery.' },
    { q: 'Anything without meat?', a: 'The tofu quinoa bowl has no meat.' },
];
