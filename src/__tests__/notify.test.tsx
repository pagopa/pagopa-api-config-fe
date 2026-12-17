import {toast} from "react-toastify";
import {notifyApplied, notifyError, notifySuccess} from "../util/notify";

/**
 * @jest-environment jsdom
 */

jest.mock("react-toastify", () => ({toast: {success: jest.fn(), error: jest.fn()}}));

const result = {applied: true, completed: true, verified: true, written: 3, failed: 0, not_attempted: 0, failures: [], warnings: []};

beforeEach(() => jest.clearAllMocks());

test("errors and successes use the colored toasts of the rest of the site", () => {
    notifyError("boom");
    notifySuccess("done");

    expect(toast.error).toHaveBeenCalledWith(expect.any(Function), {theme: "colored"});
    expect(toast.success).toHaveBeenCalledWith("done", {theme: "colored"});
});

test("a completed and verified apply shows a success toast with the rows written", () => {
    notifyApplied(result as any);

    expect(toast.success).toHaveBeenCalledWith("Applicato: 3 righe scritte e verificate.", {theme: "colored"});
});

test("an apply that did not finish or was not verified is not announced as a success", () => {
    notifyApplied({...result, completed: false} as any);
    notifyApplied({...result, verified: false} as any);

    expect(toast.success).not.toHaveBeenCalled();
});
