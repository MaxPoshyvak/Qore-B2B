import { getActiveHappyHourEnd, type HappyHourRuleResponse } from '@my-app/types';

import type { ActiveHappyHourRule } from '../hooks/usePublicHappyHour';

/** Rules active at `now`, by the clock of the venue: the same check the server uses for the bill. */
export function getActiveRules(rules: HappyHourRuleResponse[], now: Date): ActiveHappyHourRule[] {
    return rules.flatMap((rule) => {
        const end = rule.isActive ? getActiveHappyHourEnd(rule, now, rule.timeZone) : null;
        return end ? [{ ...rule, endsAtMs: end.getTime() }] : [];
    });
}

/** Keeps the previous list while the same rules are active, so the menu renders again only on a real change. */
export function keepSameRules(previous: ActiveHappyHourRule[], next: ActiveHappyHourRule[]): ActiveHappyHourRule[] {
    const same =
        previous.length === next.length &&
        next.every((rule, i) => rule.id === previous[i].id && rule.endsAtMs === previous[i].endsAtMs);
    return same ? previous : next;
}
