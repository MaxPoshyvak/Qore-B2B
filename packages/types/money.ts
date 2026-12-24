/** Currencies Stripe charges in whole units, without cents. */
const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'CLP', 'VND']);

/** Smallest units in one whole unit of the currency: 100 cents, or 1 for JPY. */
function minorUnitFactor(currency: string): number {
    return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 1 : 100;
}

/** Whole number of the smallest currency units. Use it to add up and compare money. */
export function toMinorUnits(amount: number, currency = 'USD'): number {
    // The epsilon keeps values such as 1.005 (stored as 1.00499…) rounding up.
    return Math.round(amount * minorUnitFactor(currency) + 1e-6);
}

export function fromMinorUnits(units: number, currency = 'USD'): number {
    return units / minorUnitFactor(currency);
}

/** Rounds to an amount that can really be charged in the currency. */
export function roundMoney(amount: number, currency = 'USD'): number {
    return fromMinorUnits(toMinorUnits(amount, currency), currency);
}

/**
 * One guest's part of an equally split bill. The last payer also takes the rounding
 * leftover (10.00 / 3 = 3.33 + 3.33 + 3.34), otherwise the bill could never be closed.
 */
export function calculateEqualShare(
    totalAmount: number,
    remainingAmount: number,
    totalParts: number,
    currency = 'USD',
): number {
    const remaining = Math.max(0, toMinorUnits(remainingAmount, currency));
    const share = Math.min(remaining, Math.round(toMinorUnits(totalAmount, currency) / totalParts));
    const leftover = remaining - share;

    return fromMinorUnits(leftover < totalParts ? remaining : share, currency);
}
