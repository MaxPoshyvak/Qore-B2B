import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';

import { SEGMENT_NAMESPACES, type MessageSegment } from '@/i18n/namespaces';

/** Sends the browser only the translations this part of the site uses, not all of them. */
export async function SegmentMessages({ segment, children }: { segment: MessageSegment; children: ReactNode }) {
    const [locale, all] = await Promise.all([getLocale(), getMessages()]);
    const messages = Object.fromEntries(SEGMENT_NAMESPACES[segment].map((name) => [name, all[name]]));

    return (
        <NextIntlClientProvider locale={locale} messages={messages}>
            {children}
        </NextIntlClientProvider>
    );
}
