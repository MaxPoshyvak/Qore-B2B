'use client';

import { useTranslations } from 'next-intl';

import { mono } from '@/shared/lib/fonts';
import { CAPABILITIES } from '../../config/landing-data';

export function CapabilitiesMarquee() {
    const t = useTranslations('landing.capabilities');

    return (
        <div className="overflow-hidden border-y border-[#E7E5E0] bg-[#F2F1EE] py-5 dark:border-[#232327] dark:bg-[#0F0F12]">
            <div className="flex w-max animate-[marquee_26s_linear_infinite] gap-14">
                {[...CAPABILITIES, ...CAPABILITIES].map((name, i) => (
                    <span
                        key={i}
                        aria-hidden={i >= CAPABILITIES.length}
                        className={`${mono.className} flex items-center gap-3 whitespace-nowrap text-[13px] uppercase tracking-widest text-[#6B6A65]/70 dark:text-[#94938D]/60`}>
                        <span className="h-1 w-1 rounded-full bg-[#3B82F6]/60" />
                        {t(name)}
                    </span>
                ))}
            </div>
        </div>
    );
}
