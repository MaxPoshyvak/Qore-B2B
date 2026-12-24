import { describe, expect, it } from 'bun:test';
import {
    getActiveHappyHourEnd,
    getOpeningStatus,
    getZonedTime,
    normalizeWorkingHours,
    toZonedIsoString,
    updateTenantSettingsSchema,
    zonedTimeToDate,
} from '@my-app/types';

const KYIV = 'Europe/Kyiv';
const at = (iso: string) => new Date(iso);

describe('venue clock', () => {
    it('shows the time, date and weekday of the venue', () => {
        // Thursday evening in UTC is already Friday in Kyiv.
        expect(getZonedTime(at('2026-12-24T22:30:00Z'), KYIV)).toMatchObject({
            dateKey: '2026-12-25',
            time: '00:30',
            weekday: 5,
        });
        expect(getZonedTime(at('2026-12-24T22:30:00Z'), 'America/New_York').time).toBe('17:30');
    });

    it('converts venue time to a moment, also around daylight saving changes', () => {
        expect(zonedTimeToDate('2026-12-24', 0, KYIV).toISOString()).toBe('2026-12-23T22:00:00.000Z');
        expect(zonedTimeToDate('2026-07-01', 0, KYIV).toISOString()).toBe('2026-06-30T21:00:00.000Z');
        // Clocks go forward on 2026-03-29 at 03:00 and back on 2026-10-25 at 04:00.
        expect(zonedTimeToDate('2026-03-29', 10 * 60, KYIV).toISOString()).toBe('2026-03-29T07:00:00.000Z');
        expect(zonedTimeToDate('2026-10-25', 10 * 60, KYIV).toISOString()).toBe('2026-10-25T08:00:00.000Z');
        expect(toZonedIsoString(at('2026-12-24T17:00:00Z'), KYIV)).toBe('2026-12-24T19:00:00+02:00');
    });

    it('accepts only real time zones in the settings', () => {
        expect(updateTenantSettingsSchema.safeParse({ timezone: KYIV }).success).toBe(true);
        expect(updateTenantSettingsSchema.safeParse({ timezone: 'Mars/Base' }).success).toBe(false);
    });
});

describe('opening hours', () => {
    const everyDay = (day: object) =>
        Object.fromEntries(
            ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((key) => [key, day]),
        );

    it('reads both saved formats as one', () => {
        const day = { isOpen: true, openTime: '08:00', closeTime: '23:00' };

        expect(normalizeWorkingHours({ monday: { isOpen: true, open: '08:00', close: '23:00' } })).toEqual({
            monday: day,
        });
        expect(normalizeWorkingHours(JSON.stringify({ monday: day }))).toEqual({ monday: day });
        expect(normalizeWorkingHours(null)).toEqual({});
    });

    it('is open by the clock of the venue', () => {
        const hours = everyDay({ isOpen: true, open: '08:00', close: '23:00' });

        // 20:30 UTC is 22:30 in Kyiv and 21:30 UTC is 23:30.
        expect(getOpeningStatus(hours, at('2026-12-24T20:30:00Z'), KYIV)).toEqual({ status: 'open_now', time: '23:00' });
        expect(getOpeningStatus(hours, at('2026-12-24T21:30:00Z'), KYIV)).toEqual({
            status: 'closed_day',
            dayKey: 'friday',
            time: '08:00',
        });
        expect(getOpeningStatus(hours, at('2026-12-24T04:00:00Z'), KYIV)).toEqual({
            status: 'closed_today',
            time: '08:00',
        });
        expect(getOpeningStatus({}, at('2026-12-24T04:00:00Z'), KYIV)).toEqual({ status: 'not_set' });
    });

    it('stays open until midnight and after it', () => {
        const midnight = everyDay({ isOpen: true, openTime: '18:00', closeTime: '00:00' });
        const thursdayNight = { thursday: { isOpen: true, openTime: '18:00', closeTime: '02:00' } };

        expect(getOpeningStatus(midnight, at('2026-12-24T21:30:00Z'), KYIV).status).toBe('open_now');
        expect(getOpeningStatus(midnight, at('2026-12-24T22:30:00Z'), KYIV).status).toBe('closed_today');
        expect(getOpeningStatus(thursdayNight, at('2026-12-24T23:30:00Z'), KYIV)).toEqual({
            status: 'open_now',
            time: '02:00',
        });
        expect(getOpeningStatus(thursdayNight, at('2026-12-25T00:30:00Z'), KYIV)).toEqual({
            status: 'closed_day',
            dayKey: 'thursday',
            time: '18:00',
        });
    });
});

describe('happy hour', () => {
    const end = (rule: { startTime: string; endTime: string }, iso: string) =>
        getActiveHappyHourEnd({ daysOfWeek: [5], ...rule }, at(iso), KYIV)?.toISOString() ?? null;

    it('follows the clock of the venue', () => {
        const rule = { startTime: '16:00', endTime: '18:00' };

        expect(end(rule, '2026-12-25T13:59:00Z')).toBeNull();
        expect(end(rule, '2026-12-25T14:00:00Z')).toBe('2026-12-25T16:00:00.000Z');
        expect(end(rule, '2026-12-25T16:00:00Z')).toBeNull();
    });

    it('continues past midnight only for the night it started', () => {
        const rule = { startTime: '22:00', endTime: '02:00' };

        expect(end(rule, '2026-12-24T23:00:00Z')).toBeNull(); // Friday 01:00, Thursday's night
        expect(end(rule, '2026-12-25T21:00:00Z')).toBe('2026-12-26T00:00:00.000Z'); // Friday 23:00
        expect(end(rule, '2026-12-25T23:00:00Z')).toBe('2026-12-26T00:00:00.000Z'); // Saturday 01:00
        expect(end(rule, '2026-12-26T00:00:00Z')).toBeNull();
    });
});
