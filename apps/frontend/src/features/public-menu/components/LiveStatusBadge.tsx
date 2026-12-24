'use client';

import { motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import { DEFAULT_TIME_ZONE, getOpeningStatus } from '@my-app/types';

import { mono } from '@/shared/lib/fonts';

export function LiveStatusBadge({ workingHours, timeZone }: { workingHours: unknown; timeZone?: string }) {
    const t = useTranslations('venue');
    const info = getOpeningStatus(workingHours, new Date(), timeZone ?? DEFAULT_TIME_ZONE);
    const isOpen = info.status === 'open_now';
    const hasHours = info.status !== 'not_set';

    let displayLabel = t('currentlyClosed');
    if (info.status === 'not_set') {
        displayLabel = t('hoursNotSet');
    } else if (info.status === 'open_now') {
        displayLabel = t('openNowCloses', { time: info.time });
    } else if (info.status === 'closed_today') {
        displayLabel = t('closedOpensToday', { time: info.time });
    } else if (info.status === 'closed_day') {
        displayLabel = t('closedOpensDay', { day: t(`days.${info.dayKey}` as any), time: info.time });
    }

    if (!hasHours) {
        return (
            <span
                className={`${mono.className} inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-black/5 px-2.5 py-1 text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-[#6B6A65] dark:border-white/15 dark:bg-white/10 dark:text-[#94938D]`}>
                <span className="h-1.5 w-1.5 rounded-full bg-[#9C9B95]" />
                {displayLabel}
            </span>
        );
    }

    const tone = isOpen
        ? 'border-[#10B981]/30 bg-[#10B981]/15 text-[#04916C] dark:text-[#10B981]'
        : 'border-[#F59E0B]/30 bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24]';
    const dot = isOpen ? 'bg-[#10B981]' : 'bg-[#F59E0B]';

    return (
        <motion.span
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className={`${mono.className} inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] sm:text-[11px] font-medium uppercase tracking-wider ${tone}`}>
            <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2">
                <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${dot}`} />
                <span className={`relative inline-flex h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full ${dot}`} />
            </span>
            {displayLabel}
        </motion.span>
    );
}
