import { DEFAULT_TIME_ZONE, resolveTimeZone } from '@my-app/types';

/** Formats a moment the way a clock and a calendar in the venue would show it. */
export function formatVenueDateTime(
    iso: string,
    timeZone: string | null | undefined,
    options: Intl.DateTimeFormatOptions,
): string {
    return new Date(iso).toLocaleString(undefined, {
        ...options,
        timeZone: resolveTimeZone(timeZone ?? DEFAULT_TIME_ZONE),
    });
}
