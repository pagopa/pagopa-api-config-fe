import React from "react";
import {render, screen} from "@testing-library/react";
import {canWrite, useCanWrite, WRITERS_GROUP_ID} from "../util/permissions";

/**
 * @jest-environment jsdom
 */

// eslint-disable-next-line functional/no-let
let mockAccounts: ReadonlyArray<unknown> = [];
jest.mock("@azure/msal-react", () => ({useMsal: () => ({instance: {}, accounts: mockAccounts})}));

test("an account in the writers group can write", () => {
    expect(canWrite({idTokenClaims: {groups: ["other", WRITERS_GROUP_ID]}} as any)).toBe(true);
});

test("an account in other groups only, without groups, without claims or without a session cannot write", () => {
    expect(canWrite({idTokenClaims: {groups: ["other"]}} as any)).toBe(false);
    expect(canWrite({idTokenClaims: {}} as any)).toBe(false);
    expect(canWrite({} as any)).toBe(false);
    expect(canWrite(undefined)).toBe(false);
});

test("a groups claim that is not a list (token overage) does not grant writing", () => {
    expect(canWrite({idTokenClaims: {groups: WRITERS_GROUP_ID}} as any)).toBe(false);
});

const Probe = () => <span>{useCanWrite() ? "writer" : "reader"}</span>;

test("the hook reads the first signed-in account", () => {
    mockAccounts = [{idTokenClaims: {groups: [WRITERS_GROUP_ID]}}];
    const {unmount} = render(<Probe/>);
    expect(screen.getByText("writer")).toBeInTheDocument();
    unmount();

    mockAccounts = [{idTokenClaims: {groups: []}}];
    render(<Probe/>);
    expect(screen.getByText("reader")).toBeInTheDocument();
});
