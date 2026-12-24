import { DEFAULT_TIME_ZONE, toZonedIsoString } from '@my-app/types';

/** All time zones this browser knows, plus the saved one. */
export function getTimeZoneOptions(current: string): { value: string; label: string }[] {
    const known = Intl.supportedValuesOf('timeZone').map((name) => (name === 'Europe/Kiev' ? 'Europe/Kyiv' : name));
    const now = new Date();

    return [...new Set([...known, current, DEFAULT_TIME_ZONE])].sort().map((value) => ({
        value,
        label: `${value.replaceAll('_', ' ')} (UTC${toZonedIsoString(now, value).slice(-6)})`,
    }));
}
