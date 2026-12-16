/**
 * Math on card ranges written as digit strings.
 *
 * BIN ranges have up to 19 digits, more than a JS number holds exactly (and the build target has no
 * BigInt), so every operation here works on the digits themselves.
 */

export interface DigitRange {
    readonly low: string;
    readonly high: string;
}

/** Digits that matter for the ratio: 15 digits fit a double exactly. */
const RATIO_DIGITS = 15;

const stripZeros = (digits: string): string => {
    const stripped = digits.replace(/^0+/, "");
    return stripped === "" ? "0" : stripped;
};

/** Numeric comparison of two non-negative digit strings of any length: -1, 0 or 1. */
export const compareDigits = (a: string, b: string): -1 | 0 | 1 => {
    const x = stripZeros(a);
    const y = stripZeros(b);
    if (x.length !== y.length) {
        return x.length < y.length ? -1 : 1;
    }
    // same length: lexicographic order is numeric order
    if (x === y) {
        return 0;
    }
    return x < y ? -1 : 1;
};

/** a - b for digit strings with a >= b (the caller clamps), schoolbook subtraction with borrow. */
export const subtractDigits = (a: string, b: string): string => {
    const x = stripZeros(a);
    const y = stripZeros(b).padStart(x.length, "0");
    const out: Array<string> = [];
    // eslint-disable-next-line functional/no-let
    let borrow = 0;
    // eslint-disable-next-line functional/no-let
    for (let i = x.length - 1; i >= 0; i--) {
        // eslint-disable-next-line functional/no-let
        let digit = Number(x[i]) - Number(y[i]) - borrow;
        borrow = digit < 0 ? 1 : 0;
        digit = digit < 0 ? digit + 10 : digit;
        // eslint-disable-next-line functional/immutable-data
        out.unshift(String(digit));
    }
    return stripZeros(out.join(""));
};

/**
 * Position of a value inside a window as a number in [0, 1], for drawing. Only the leading digits of
 * the span are kept (precision of a pixel is plenty), so there is no overflow and no BigInt.
 */
export const ratioInWindow = (value: string, low: string, high: string): number => {
    if (compareDigits(value, low) <= 0) {
        return 0;
    }
    if (compareDigits(value, high) >= 0) {
        return compareDigits(high, low) === 0 ? 0 : 1;
    }
    const span = subtractDigits(high, low);
    const offset = subtractDigits(value, low);
    // drop the same number of low digits from both so their ratio is preserved
    const drop = Math.max(0, span.length - RATIO_DIGITS);
    const spanHead = Number(span.slice(0, span.length - drop));
    const offsetHead = Number(offset.length > drop ? offset.slice(0, offset.length - drop) : "0");
    return Math.min(1, offsetHead / spanHead);
};

/** Smallest window containing every range: from the smallest low to the largest high. */
export const windowOf = (ranges: ReadonlyArray<DigitRange>): DigitRange => {
    if (ranges.length === 0) {
        return {low: "0", high: "0"};
    }
    return ranges.reduce((window, range) => ({
        low: compareDigits(range.low, window.low) < 0 ? range.low : window.low,
        high: compareDigits(range.high, window.high) > 0 ? range.high : window.high,
    }), ranges[0]);
};
