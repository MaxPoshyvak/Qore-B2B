import { z } from 'zod';

/** Used for venues that have not chosen a time zone yet. */
export const DEFAULT_TIME_ZONE = 'Europe/Kyiv';

const MINUTE_MS = 60_000;

/** Browsers released before the 2022 rename only know the old name. */
const LEGACY_TIME_ZONES: Record<string, string> = { 'Europe/Kyiv': 'Europe/Kiev' };

const formatters = new Map<string, Intl.DateTimeFormat>();

function createFormatter(timeZone: string): Intl.DateTimeFormat | null {
    try {
        return new Intl.DateTimeFormat('en-US', {
            timeZone,
            hourCycle: 'h23',
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            second: 'numeric',
        });
    } catch {
        return null;
    }
}

function getFormatter(timeZone: string): Intl.DateTimeFormat {
    const cached = formatters.get(timeZone);
    if (cached) return cached;

    const formatter =
        createFormatter(timeZone) ??
        createFormatter(LEGACY_TIME_ZONES[timeZone] ?? 'UTC') ??
        createFormatter('UTC')!;
    formatters.set(timeZone, formatter);
    return formatter;
}

/** The name of the zone this browser or server knows, safe to pass to `Intl`. */
export function resolveTimeZone(timeZone: string): string {
    return getFormatter(timeZone).resolvedOptions().timeZone;
}

export function isTimeZone(value: string): boolean {
    return createFormatter(value) !== null || value in LEGACY_TIME_ZONES;
}

export const timeZoneSchema = z.string().refine(isTimeZone, 'Unknown time zone');

/** Time zone of this device, under its current name. */
export function getDeviceTimeZone(): string {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIME_ZONE;
    return timeZone === 'Europe/Kiev' ? 'Europe/Kyiv' : timeZone;
}

/** What a clock and a calendar on the wall of the venue show. */
export interface ZonedTime {
    year: number;
    month: number;
    day: number;
    /** 0 = Sunday. */
    weekday: number;
    /** Minutes since midnight. */
    minutes: number;
    /** YYYY-MM-DD */
    dateKey: string;
    /** HH:mm */
    time: string;
}

const pad = (value: number) => String(value).padStart(2, '0');

function getOffsetMs(date: Date, timeZone: string): number {
    const parts: Record<string, number> = {};
    for (const { type, value } of getFormatter(timeZone).formatToParts(date)) parts[type] = Number(value);
    const wallClock = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return wallClock - Math.floor(date.getTime() / 1000) * 1000;
}

export function getZonedTime(date: Date, timeZone: string): ZonedTime {
    const local = new Date(date.getTime() + getOffsetMs(date, timeZone));
    const year = local.getUTCFullYear();
    const month = local.getUTCMonth() + 1;
    const day = local.getUTCDate();
    const time = `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;

    return {
        year,
        month,
        day,
        weekday: local.getUTCDay(),
        minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
        dateKey: `${year}-${pad(month)}-${pad(day)}`,
        time,
    };
}

/**
 * The moment when the venue's clock shows `minutes` after midnight of `dateKey` (YYYY-MM-DD).
 * `minutes` may be negative or above 1440 to reach the neighbouring days.
 */
export function zonedTimeToDate(dateKey: string, minutes: number, timeZone: string): Date {
    const [year, month, day] = dateKey.split('-').map(Number);
    const wallClock = Date.UTC(year, month - 1, day, 0, minutes);
    const guess = wallClock - getOffsetMs(new Date(wallClock), timeZone);
    // The offset may differ on the other side of a daylight saving change.
    return new Date(wallClock - getOffsetMs(new Date(guess), timeZone));
}

export function addDays(dateKey: string, days: number): string {
    const [year, month, day] = dateKey.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Weekday of a calendar date, 0 = Sunday. */
export function getWeekday(dateKey: string): number {
    return new Date(`${dateKey}T00:00:00Z`).getUTCDay();
}

/** ISO string with the venue's UTC offset, e.g. `2026-12-25T19:00:00+02:00`. */
export function toZonedIsoString(date: Date, timeZone: string): string {
    const { dateKey, time } = getZonedTime(date, timeZone);
    const offset = Math.round(getOffsetMs(date, timeZone) / MINUTE_MS);
    const sign = offset < 0 ? '-' : '+';
    return `${dateKey}T${time}:00${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}
