import { describe, expect, it } from 'bun:test';
import type { HappyHourRuleResponse } from '@my-app/types';

import { getActiveRules, keepSameRules } from './active-rules';

const rule = {
    id: 'r1',
    isActive: true,
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    startTime: '17:00',
    endTime: '19:00',
    timeZone: 'Europe/Kyiv',
} as HappyHourRuleResponse;

const at = (time: string) => new Date(`2026-12-24T${time}+02:00`);

describe('active happy hour rules', () => {
    it('keeps the same list while nothing changes, so the menu does not render every second', () => {
        const first = getActiveRules([rule], at('18:00:00'));
        expect(first).toHaveLength(1);
        expect(keepSameRules(first, getActiveRules([rule], at('18:00:01')))).toBe(first);
    });

    it('returns a new list when a rule ends', () => {
        const first = getActiveRules([rule], at('18:59:59'));
        expect(keepSameRules(first, getActiveRules([rule], at('19:00:00')))).toEqual([]);
    });
});
