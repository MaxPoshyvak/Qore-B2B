'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { getActiveHappyHourEnd, type HappyHourRuleResponse, type MenuItemResponse } from '@my-app/types';

import { PublicHappyHourApi } from '../api/public-happy-hour.api';

/**
 * Структура "правило, яке зараз діє" з додатковим полем `endsAtMs` —
 * абсолютний час (epoch ms) закінчення дії.
 *
 * Якщо `endTime` менше за `startTime` (наприклад, 22:00 → 02:00),
 * інтервал переходить через північ — `endsAtMs` тоді вже у наступній добі.
 */
export type ActiveHappyHourRule = HappyHourRuleResponse & {
    endsAtMs: number;
};

/**
 * Чи діє правило на цю позицію меню (без урахування ціни).
 *
 * Логіка матчингу:
 *  - Якщо у правила немає ні `categories`, ні `items` — діє на ВСЕ меню.
 *  - Якщо `itemId` позиції збігається з одним з itemIds правила — діє.
 *  - Якщо `categoryId` позиції збігається з одним з categoryIds правила — діє.
 */
export function ruleAppliesToItem(item: MenuItemResponse, rule: ActiveHappyHourRule): boolean {
    const matchesItem = rule.items.some((i) => i.id === item.id);
    const matchesCategory = rule.categories.some((c) => c.id === item.categoryId);
    const appliesToEverything = rule.items.length === 0 && rule.categories.length === 0;

    return matchesItem || matchesCategory || appliesToEverything;
}

/**
 * Застосовує правило до вже порахованої суми `subtotal`
 * (базова ціна + сума надбавок за обрані модифікатори).
 *
 * ВАЖЛИВО: знижка вважається від ПОВНОЇ конфігурації страви, а не від базової
 * ціни. Інакше гість, що додав платні топінги, отримував меншу знижку, ніж та,
 * що обіцяна правилом.
 *
 * Повертає нову ціну або `null`, якщо правило не застосовується.
 */
export function calculateDiscountedSubtotal(
    item: MenuItemResponse,
    rule: ActiveHappyHourRule,
    subtotal: number,
): number | null {
    if (!Number.isFinite(subtotal)) return null;
    if (!ruleAppliesToItem(item, rule)) return null;

    if (rule.discountType === 'PERCENTAGE') {
        const pct = Math.min(100, Math.max(0, rule.discountValue));
        return Math.max(0, subtotal * (1 - pct / 100));
    }

    // FIXED: віднімаємо фіксовану суму, не нижче 0.
    return Math.max(0, subtotal - rule.discountValue);
}

/**
 * Застосовує правило до базової ціни позиції (без модифікаторів).
 * Використовується картками меню, де конфігурації ще немає.
 */
export function calculateDiscountedPrice(
    item: MenuItemResponse,
    rule: ActiveHappyHourRule,
): number | null {
    const basePrice = Number.parseFloat(item.price);
    if (!Number.isFinite(basePrice)) return null;

    return calculateDiscountedSubtotal(item, rule, basePrice);
}

/**
 * Найкраща (найвигідніша) знижка для конкретного `subtotal`.
 * Це основна функція для кошика та модалки кастомізації.
 */
export function pickBestDiscountForSubtotal(
    item: MenuItemResponse,
    rules: ActiveHappyHourRule[],
    subtotal: number,
): { rule: ActiveHappyHourRule; finalPrice: number } | null {
    let best: { rule: ActiveHappyHourRule; finalPrice: number } | null = null;

    for (const rule of rules) {
        const candidate = calculateDiscountedSubtotal(item, rule, subtotal);
        if (candidate === null) continue;
        if (best === null || candidate < best.finalPrice) {
            best = { rule, finalPrice: candidate };
        }
    }

    return best;
}

/** Повертає найкращу знижку для базової ціни позиції (для карток меню). */
export function pickBestDiscount(
    item: MenuItemResponse,
    rules: ActiveHappyHourRule[],
): { rule: ActiveHappyHourRule; finalPrice: number } | null {
    const basePrice = Number.parseFloat(item.price);
    if (!Number.isFinite(basePrice)) return null;

    return pickBestDiscountForSubtotal(item, rules, basePrice);
}

/** Форматує `endsAtMs - now` у вигляді "12m 34s" / "1h 05m". */
export function formatRemainingTime(msLeft: number): string {
    if (msLeft <= 0) return '0s';

    const totalSeconds = Math.floor(msLeft / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
        return `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
    }
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

type UsePublicHappyHourParams = {
    slug: string;
    enabled?: boolean;
};

/**
 * Головний хук: тягне правила, оцінює "які зараз активні" щосекунди
 * (через `setInterval`), і повертає список `ActiveHappyHourRule`.
 *
 * `now` оновлюється локально — це усуває мережевий джиттер і дозволяє
 * UI зворотного відліку працювати без перезапитів.
 */
export function usePublicHappyHour({ slug, enabled = true }: UsePublicHappyHourParams) {
    const query = useQuery({
        queryKey: ['public-happy-hour', slug] as const,
        queryFn: () => PublicHappyHourApi.getActiveRules(slug),
        enabled: Boolean(slug) && enabled,
        // Кешуємо на 1 хвилину — правила змінюються рідко, а таймер
        // і так оновлює UI щосекунди локально.
        staleTime: 60_000,
    });

    const [now, setNow] = useState<Date>(() => new Date());

    const hasRules = (query.data?.length ?? 0) > 0;

    useEffect(() => {
        if (!enabled || !hasRules) return;
        // 1-секундний тік — лише коли є правила, щоб не навантажувати CPU/батарею даремно.
        const id = window.setInterval(() => setNow(new Date()), 1000);
        return () => window.clearInterval(id);
    }, [enabled, hasRules]);

    const activeRules = useMemo<ActiveHappyHourRule[]>(() => {
        const rules = query.data ?? [];
        return rules.flatMap((rule) => {
            // The same check the server uses for the bill, by the clock of the venue.
            const end = rule.isActive ? getActiveHappyHourEnd(rule, now, rule.timeZone) : null;
            return end ? [{ ...rule, endsAtMs: end.getTime() }] : [];
        });
    }, [query.data, now]);

    return {
        ...query,
        activeRules,
        now,
    };
}
