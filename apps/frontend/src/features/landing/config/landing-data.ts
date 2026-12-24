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

/* ------------------------------------------------------------------ */
/*  Hero metrics                                                       */
/* ------------------------------------------------------------------ */

export type HeroMetric = {
    value: number;
    prefix?: string;
    suffix?: string;
    label: string;
};

export const HERO_METRICS: HeroMetric[] = [
    { value: 28, prefix: '+', suffix: '%', label: 'Average check lift' },
    { value: 3, suffix: 'x', label: 'Faster table turnover' },
    { value: 15, prefix: '<', suffix: 's', label: 'Instant bill payment' },
];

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
        desc: 'The menu opens instantly in the browser — no app, no sign-up.',
    },
    {
        n: '02',
        icon: Users,
        title: 'Order together',
        desc: 'Everyone at the table sees one cart and what others add, in real time.',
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
        desc: '86 a dish from the kitchen and it disappears from every active table session instantly.',
    },
    {
        icon: Timer,
        title: 'Happy Hour',
        desc: 'A discount with a live countdown; prices recalculate automatically when it ends.',
        iconType: 'lightning',
    },
    {
        icon: Star,
        title: 'NPS scores',
        desc: 'Guests rate their visit right after paying — a low score pings you on Telegram instantly.',
    },
];

/* ------------------------------------------------------------------ */
/*  AI section                                                         */
/* ------------------------------------------------------------------ */

export type AiPill = { icon: ElementType; title: string };

export const AI_PILLS: AiPill[] = [
    { icon: Palette, title: 'Design from a prompt' },
    { icon: TrendingUp, title: 'Upsell in cart' },
    { icon: BarChart3, title: 'AI NPS summaries' },
];

/* ------------------------------------------------------------------ */
/*  Integrations marquee                                              */
/* ------------------------------------------------------------------ */

export const INTEGRATIONS: string[] = [
    'Stripe',
    'Square',
    'Toast POS',
    'Lightspeed',
    'Twilio',
    'PayPal',
    'Cloudinary',
    'Adyen',
];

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
    { q: 'Recommend something spicy, gluten-free', a: 'Shrimp tom yum — spicy, gluten-free, ready in 15 min.' },
    { q: 'What pairs well with a cappuccino?', a: 'Almond croissant — ordered together 68% of the time.' },
    { q: 'Anything meat-free and quick?', a: 'Tofu quinoa bowl — ready in 10 min, 320 cal.' },
];
