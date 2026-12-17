import React from "react";
import {toast} from "react-toastify";
import {ApplyResult} from "../../generated/api/ApplyResult";

/**
 * Notifications of the BIN table, in the same toasts as the rest of the site: coloured, closed after a few
 * seconds or by hand (see the ToastContainer of the layout).
 */

/** A failed call. `toast-width` keeps long server messages readable, as in the other pages. */
export const notifyError = (message: string): void => {
    toast.error(() => <div className="toast-width">{message}</div>, {theme: "colored"});
};

export const notifySuccess = (message: string): void => {
    toast.success(message, {theme: "colored"});
};

/**
 * A completed and verified apply. Anything else (writes stopped halfway, result not verified) is not a
 * success: the page keeps showing it as a warning with the details, which a toast would hide too soon.
 */
export const notifyApplied = (result: ApplyResult): void => {
    if (result.completed && result.verified) {
        notifySuccess(`Applicato: ${result.written} righe scritte e verificate.`);
    }
};
