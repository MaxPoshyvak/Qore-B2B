import { getZonedTime } from './time';

export const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface OpeningDay {
    isOpen: boolean;
    openTime?: string;
    closeTime?: string;
}

export type OpeningHours = Partial<Record<Weekday, OpeningDay>>;

/** Minutes from midnight, or null when the value is not an HH:mm time. */
export function parseTimeToMinutes(value: unknown): number | null {
    const match = typeof value === 'string' ? /^(\d{1,2}):([0-5]\d)$/.exec(value.trim()) : null;
    if (!match || Number(match[1]) > 23) return null;
    return Number(match[1]) * 60 + Number(match[2]);
}

function parseObject(value: unknown): Record<string, unknown> | null {
    if (typeof value === 'string') {
        try {
            return parseObject(JSON.parse(value));
        } catch {
            return null;
        }
    }
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

/**
 * Reads stored working hours. Older venues, the seed and the fast-venue tool saved
 * `open`/`close` instead of `openTime`/`closeTime`; both are understood here, so the rest
 * of the code only sees one format.
 */
export function normalizeWorkingHours(value: unknown): OpeningHours {
    const week = parseObject(value);
    const result: OpeningHours = {};
    if (!week) return result;

    for (const weekday of WEEKDAYS) {
        const day = parseObject(week[weekday]);
        if (!day) continue;

        const openTime = day.openTime ?? day.open;
        const closeTime = day.closeTime ?? day.close;
        result[weekday] = {
            isOpen: day.isOpen !== false,
            ...(parseTimeToMinutes(openTime) !== null && { openTime: String(openTime).trim() }),
            ...(parseTimeToMinutes(closeTime) !== null && { closeTime: String(closeTime).trim() }),
        };
    }
    return result;
}

const MINUTES_PER_DAY = 24 * 60;

export type OpeningStatus =
    | { status: 'not_set' }
    | { status: 'open_now'; time: string }
    | { status: 'closed_today'; time: string }
    | { status: 'closed_day'; dayKey: Weekday; time: string }
    | { status: 'closed' };

/** Whether the venue is open at `now` by its own clock, and when it opens or closes next. */
export function getOpeningStatus(workingHours: unknown, now: Date, timeZone: string): OpeningStatus {
    const hours = normalizeWorkingHours(workingHours);
    if (Object.keys(hours).length === 0) return { status: 'not_set' };

    const { weekday, minutes } = getZonedTime(now, timeZone);
    const getDay = (offset: number) => hours[WEEKDAYS[(weekday + offset + 7) % 7]];

    // After midnight the venue may still be open since the previous evening.
    for (const [day, at] of [
        [getDay(0), minutes],
        [getDay(-1), minutes + MINUTES_PER_DAY],
    ] as const) {
        const open = parseTimeToMinutes(day?.openTime);
        const close = parseTimeToMinutes(day?.closeTime);
        if (!day?.isOpen || !day.closeTime || open === null || close === null) continue;
        if (at >= open && at < (close > open ? close : close + MINUTES_PER_DAY)) {
            return { status: 'open_now', time: day.closeTime };
        }
    }

    for (let offset = 0; offset <= 7; offset++) {
        const day = getDay(offset);
        const open = parseTimeToMinutes(day?.openTime);
        if (!day?.isOpen || !day.openTime || open === null) continue;
        if (offset > 0) {
            return { status: 'closed_day', dayKey: WEEKDAYS[(weekday + offset) % 7], time: day.openTime };
        }
        if (minutes < open) return { status: 'closed_today', time: day.openTime };
    }
    return { status: 'closed' };
}
