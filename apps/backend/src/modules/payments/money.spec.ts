import { describe, expect, it } from 'bun:test';
import { calculateEqualShare, roundMoney, toMinorUnits } from '@my-app/types';

/** Pays the bill share by share and returns what every guest was charged. */
function payInShares(total: number, parts: number, currency = 'USD'): number[] {
    const shares: number[] = [];
    let remaining = total;
    for (let i = 0; i < parts; i++) {
        const share = calculateEqualShare(total, remaining, parts, currency);
        shares.push(share);
        remaining = roundMoney(remaining - share, currency);
    }
    return shares;
}

describe('money', () => {
    it('gives the rounding leftover to the last payer', () => {
        expect(payInShares(10, 3)).toEqual([3.33, 3.33, 3.34]);
        expect(payInShares(20, 3)).toEqual([6.67, 6.67, 6.66]);
        expect(payInShares(1000, 3, 'JPY')).toEqual([333, 333, 334]);
    });

    it('always closes the bill exactly', () => {
        for (let cents = 100; cents < 3000; cents += 7) {
            for (let parts = 2; parts <= 12; parts++) {
                const paid = payInShares(cents / 100, parts).reduce((sum, share) => sum + toMinorUnits(share), 0);
                expect(paid).toBe(cents);
            }
        }
    });

    it('rounds halves up despite binary fractions', () => {
        expect(roundMoney(1.005)).toBe(1.01);
        expect(roundMoney(4.99 * 0.85)).toBe(4.24);
        expect(roundMoney(266.4, 'JPY')).toBe(266);
    });
});
