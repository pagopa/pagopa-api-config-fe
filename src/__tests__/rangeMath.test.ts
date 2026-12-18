import {compareDigits, ratioInWindow, subtractDigits, windowOf} from "../util/rangeMath";

describe("compareDigits", () => {
    test("compares numerically, not lexicographically, when lengths differ", () => {
        expect(compareDigits("9", "10")).toBe(-1);
        expect(compareDigits("10", "9")).toBe(1);
    });

    test("ignores leading zeros", () => {
        expect(compareDigits("0007", "7")).toBe(0);
    });

    test("is exact on 19-digit values that a JS number cannot tell apart", () => {
        // both round to the same double: only a string comparison sees the difference
        expect(Number("4023609999999999999")).toBe(Number("4023609999999999998"));
        expect(compareDigits("4023609999999999999", "4023609999999999998")).toBe(1);
    });
});

describe("subtractDigits", () => {
    test("subtracts with borrow across the whole length", () => {
        expect(subtractDigits("1000000000000000000", "1")).toBe("999999999999999999");
    });

    test("returns 0 for equal values", () => {
        expect(subtractDigits("4023600000000000000", "4023600000000000000")).toBe("0");
    });
});

describe("ratioInWindow", () => {
    const low = "4000000000000000000";
    const high = "5000000000000000000";

    test("maps the window edges to 0 and 1 and the middle to 0.5", () => {
        expect(ratioInWindow(low, low, high)).toBe(0);
        expect(ratioInWindow(high, low, high)).toBe(1);
        expect(ratioInWindow("4500000000000000000", low, high)).toBeCloseTo(0.5, 10);
    });

    test("a window of a single value does not divide by zero", () => {
        expect(ratioInWindow(low, low, low)).toBe(0);
    });

    test("clamps values outside the window", () => {
        expect(ratioInWindow("3000000000000000000", low, high)).toBe(0);
        expect(ratioInWindow("6000000000000000000", low, high)).toBe(1);
    });
});

describe("windowOf", () => {
    test("spans from the smallest low to the largest high", () => {
        expect(windowOf([
            {low: "4023600000000000000", high: "4023609999999999999"},
            {low: "4023500000000000000", high: "4023550000000000000"},
        ])).toEqual({low: "4023500000000000000", high: "4023609999999999999"});
    });

    test("an empty list gives an empty window", () => {
        expect(windowOf([])).toEqual({low: "0", high: "0"});
    });
});
