import {AccountInfo} from "@azure/msal-browser";
import {useMsal} from "@azure/msal-react";

/**
 * Entra ID group of the users who may change data. It is the same group the API gateway requires on every
 * non-GET call made with a token of this application (policy `apiconfig_api/jwt`), so the screens enable
 * the write actions exactly to the users the gateway lets through.
 */
export const WRITERS_GROUP_ID = "68e78f4f-ee0c-4ade-9523-0f69e71a3d2f";

/** Shown wherever a write action is disabled. */
export const READ_ONLY_HINT = "Non hai i permessi per modificare la tabella";

/**
 * True when the ID token of the account lists the writers group. This only decides what the screens offer:
 * the real check is made by the gateway. A user in too many groups gets no `groups` list in the token (only
 * a reference to it): that counts as "not a writer", so the actions stay disabled instead of failing later.
 */
export const canWrite = (account: AccountInfo | undefined): boolean => {
    const groups = (account?.idTokenClaims as {readonly groups?: unknown} | undefined)?.groups;
    return Array.isArray(groups) && groups.includes(WRITERS_GROUP_ID);
};

/** Whether the signed-in user may use the write actions. */
export const useCanWrite = (): boolean => canWrite(useMsal().accounts[0]);
