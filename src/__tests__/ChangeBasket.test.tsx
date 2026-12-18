import React from "react";
import {act, render} from "@testing-library/react";
import {ChangeBasketProvider, useChangeBasket} from "../util/ChangeBasket";

/**
 * @jest-environment jsdom
 */

type Basket = ReturnType<typeof useChangeBasket>;

/** Renders the provider and hands the live basket to the test. */
const mountBasket = () => {
    const holder: {current?: Basket} = {};
    const Probe = () => {
        // eslint-disable-next-line functional/immutable-data
        holder.current = useChangeBasket();
        return null;
    };
    render(<ChangeBasketProvider><Probe/></ChangeBasketProvider>);
    return holder as {current: Basket};
};

const update = (pk: string, values: Record<string, string>) => ({kind: "update" as const, partition_key: pk, row_key: pk, values});
const remove = (pk: string) => ({kind: "delete" as const, partition_key: pk, row_key: pk});
const insert = (bin: string) => ({kind: "insert" as const, values: {BIN: bin, ABI: "1"}});

test("starts empty and keeps the operations in the order they were added", () => {
    const basket = mountBasket();
    expect(basket.current.operations).toEqual([]);

    act(() => basket.current.add(update("402360", {CIRCUIT: "VISA"})));
    act(() => basket.current.add(remove("510000")));

    expect(basket.current.operations.map((op) => op.kind)).toEqual(["update", "delete"]);
});

test("a second operation on the same row replaces the first, so the set never touches a row twice", () => {
    const basket = mountBasket();
    act(() => basket.current.add(update("402360", {CIRCUIT: "VISA"})));
    act(() => basket.current.add(remove("402360")));

    expect(basket.current.operations).toEqual([remove("402360")]);
});

test("a new row is identified by its BIN", () => {
    const basket = mountBasket();
    act(() => basket.current.add(insert("535500")));
    act(() => basket.current.add(insert("535500")));
    act(() => basket.current.add(insert("535501")));

    expect(basket.current.operations).toHaveLength(2);
});

test("find returns the pending operation of a row", () => {
    const basket = mountBasket();
    act(() => basket.current.add(update("402360", {CIRCUIT: "MASTERCARD"})));

    expect(basket.current.find("402360", "402360")?.values).toEqual({CIRCUIT: "MASTERCARD"});
    expect(basket.current.find("1", "1")).toBeUndefined();
});

test("remove drops one operation by position and clear empties the basket", () => {
    const basket = mountBasket();
    act(() => basket.current.add(update("402360", {CIRCUIT: "VISA"})));
    act(() => basket.current.add(remove("510000")));

    act(() => basket.current.remove(0));
    expect(basket.current.operations).toEqual([remove("510000")]);

    act(() => basket.current.clear());
    expect(basket.current.operations).toEqual([]);
});

test("every change of the basket gives a new array, so a stale analysis can be recognized", () => {
    const basket = mountBasket();
    const before = basket.current.operations;
    act(() => basket.current.add(remove("510000")));

    expect(basket.current.operations).not.toBe(before);
});

test("using the basket outside its provider is a programming error", () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const Probe = () => {
        useChangeBasket();
        return null;
    };
    expect(() => render(<Probe/>)).toThrow(/ChangeBasketProvider/);
    spy.mockRestore();
});
