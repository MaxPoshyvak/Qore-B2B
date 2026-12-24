import { QueryProvider } from '@/lib/query-client';
import { AuthProvider } from '@/shared/ui/AuthProvider';
import { CookieBanner } from '@/shared/ui/CookieBanner';
import { SegmentMessages } from '@/shared/providers/SegmentMessages';
import { TrafficTracker } from '@/shared/providers/TrafficTracker';
import { ErrorReporter } from '@/shared/providers/ErrorReporter';
import { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import { getLocale } from 'next-intl/server';

import { fontVariables } from '@/shared/lib/fonts';
import { THEME_SCRIPT } from '@/shared/lib/theme-script';

import './globals.css';

export const viewport: Viewport = {
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#FAFAF8' },
        { media: '(prefers-color-scheme: dark)', color: '#0A0A0C' },
    ],
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
};

export const metadata: Metadata = {
    title: {
        default: 'Qore — QR Menu, Shared Orders & Split Bills for Restaurants',
        template: '%s | Qore',
    },
    description:
        'Restaurant web app: QR code menu, shared table cart, split bill with Stripe, kitchen screen, table reservations and AI helpers.',
    keywords: [
        'restaurant QR menu',
        'digital menu',
        'table ordering system',
        'KDS',
        'kitchen display system',
        'restaurant SaaS',
        'split bill QR',
        'table reservations',
        'Qore',
    ],
    authors: [{ name: 'Qore' }],
    creator: 'Qore',
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://useqore.app'),
    icons: {
        icon: '/icon.svg',
        shortcut: '/icon.svg',
        apple: '/icon.svg',
    },
    openGraph: {
        type: 'website',
        locale: 'en_US',
        url: 'https://useqore.app',
        siteName: 'Qore',
        title: 'Qore — QR Menu, Shared Orders & Split Bills for Restaurants',
        description:
            'Restaurant web app: QR code menu, shared table cart, split bill with Stripe, kitchen screen, table reservations and AI helpers.',
    },
    twitter: {
        card: 'summary_large_image',
        title: 'Qore — QR Menu, Shared Orders & Split Bills for Restaurants',
        description:
            'Restaurant web app: QR code menu, shared table cart, split bill with Stripe, kitchen screen, table reservations and AI helpers.',
    },
    robots: {
        index: true,
        follow: true,
    },
};

const apiOrigin = process.env.NEXT_PUBLIC_API_URL ? new URL(process.env.NEXT_PUBLIC_API_URL).origin : null;

export default async function RootLayout({ children }: { children: ReactNode }) {
    const locale = await getLocale();

    return (
        <html lang={locale} suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
                <link rel="preconnect" href="https://res.cloudinary.com" />
                <link rel="dns-prefetch" href="https://res.cloudinary.com" />
                {apiOrigin && <link rel="preconnect" href={apiOrigin} crossOrigin="use-credentials" />}
            </head>
            <body className={fontVariables}>
                <ErrorReporter />
                <SegmentMessages segment="shared">
                    <AuthProvider>
                        <QueryProvider>
                            <TrafficTracker />
                            {children}
                            <CookieBanner />
                        </QueryProvider>
                    </AuthProvider>
                </SegmentMessages>
            </body>
        </html>
    );
}

