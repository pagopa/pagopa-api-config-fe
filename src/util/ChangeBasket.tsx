import React, {createContext, useCallback, useContext, useMemo, useReducer} from "react";
import {ChangeOperation} from "./binTableApi";

/**
 * The manual changes the user has collected (edit, delete, new row) and not applied yet. They live
 * above the pages of the BIN table so they survive the navigation between the table and the changes
 * page. They are NOT kept across a page reload: nothing is written until the user applies them.
 */
export interface ChangeBasket {
    readonly operations: ReadonlyArray<ChangeOperation>;
    /** Adds an operation; a previous one on the same row is replaced (a change set never touches a row twice). */
    readonly add: (operation: ChangeOperation) => void;
    readonly remove: (index: number) => void;
    readonly clear: () => void;
    /** The pending operation on a row, if any. */
    readonly find: (partitionKey: string, rowKey: string) => ChangeOperation | undefined;
}

type Action =
    | {readonly type: "add"; readonly operation: ChangeOperation}
    | {readonly type: "remove"; readonly index: number}
    | {readonly type: "clear"};

/** An insert has no key yet: the backend stores it with PartitionKey = RowKey = BIN. */
const keyOf = (operation: ChangeOperation): string => {
    const [partitionKey, rowKey] = operation.kind === "insert"
        ? [operation.values?.BIN ?? "", operation.values?.BIN ?? ""]
        : [operation.partition_key ?? "", operation.row_key ?? ""];
    return `${partitionKey}/${rowKey}`;
};

const reducer = (state: ReadonlyArray<ChangeOperation>, action: Action): ReadonlyArray<ChangeOperation> => {
    switch (action.type) {
        case "add":
            return [...state.filter((operation) => keyOf(operation) !== keyOf(action.operation)), action.operation];
        case "remove":
            return state.filter((_, index) => index !== action.index);
        default:
            return [];
    }
};

const BasketContext = createContext<ChangeBasket | undefined>(undefined);

export function ChangeBasketProvider({children}: {readonly children: React.ReactNode}): React.ReactElement {
    const [operations, dispatch] = useReducer(reducer, []);
    const add = useCallback((operation: ChangeOperation) => dispatch({type: "add", operation}), []);
    const remove = useCallback((index: number) => dispatch({type: "remove", index}), []);
    const clear = useCallback(() => dispatch({type: "clear"}), []);
    const find = useCallback(
        (partitionKey: string, rowKey: string) => operations.find((operation) => keyOf(operation) === `${partitionKey}/${rowKey}`),
        [operations]
    );
    const basket = useMemo(() => ({operations, add, remove, clear, find}), [operations, add, remove, clear, find]);
    return <BasketContext.Provider value={basket}>{children}</BasketContext.Provider>;
}

export const useChangeBasket = (): ChangeBasket => {
    const basket = useContext(BasketContext);
    if (!basket) {
        throw new Error("useChangeBasket needs a ChangeBasketProvider above it");
    }
    return basket;
};
