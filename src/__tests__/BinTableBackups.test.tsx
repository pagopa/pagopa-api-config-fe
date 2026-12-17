import React from "react";
import {fireEvent, render, screen, waitFor} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import BinTableBackups from "../pages/bintable/BinTableBackups";
import {WRITERS_GROUP_ID} from "../util/permissions";
import * as api from "../util/binTableApi";
import * as notify from "../util/notify";

/**
 * @jest-environment jsdom
 */

// stable references: new accounts or instance objects on every render would re-trigger the page effects forever
const mockInstance = {};
const mockWriter = [{idTokenClaims: {groups: [WRITERS_GROUP_ID]}}];
const mockReader = [{idTokenClaims: {groups: ["some-other-group"]}}];
// eslint-disable-next-line functional/no-let
let mockAccounts = mockWriter;
jest.mock("@azure/msal-react", () => ({useMsal: () => ({instance: mockInstance, accounts: mockAccounts})}));
jest.mock("../util/binTableApi");
jest.mock("../util/notify");

const info = {environment: "UAT", table_name: "pagopauweuafmsaissuerrangetable", storage_account: "pagopauafm"};
const backup = (operation: string, created: string, extra: Record<string, unknown> = {}) =>
    ({blob_name: `t/${created.replace(/[-:]/g, "")}_${operation}.csv`, created_utc: created, label: "", operation, source_file: "", row_count: 2300, ...extra});
const older = backup("add", "2026-12-09T10:14:51Z", {source_file: "psp di dicembre.xlsx", label: "richiesta 42"});
const newer = backup("manual", "2026-12-10T08:00:00Z");

const renderPage = () => render(<MemoryRouter><BinTableBackups/></MemoryRouter>);

beforeEach(() => {
    mockAccounts = mockWriter;
    jest.resetAllMocks();
    (api.errorMessage as jest.Mock).mockImplementation(() => "boom");
    (api.fetchInfo as jest.Mock).mockResolvedValue(info);
    (api.listBackups as jest.Mock).mockResolvedValue([older, newer]);
});

test("lists the backups newest first with operation, label, source file and rows", async () => {
    renderPage();

    expect(await screen.findByText("psp di dicembre.xlsx")).toBeInTheDocument();
    expect(screen.getByText("richiesta 42")).toBeInTheDocument();
    const operations = screen.getAllByTestId("backup-operation").map((cell) => cell.textContent);
    expect(operations).toEqual(["manual", "add"]);
    expect(api.listBackups).toHaveBeenCalledWith(expect.anything(), expect.anything(), "", "");
});

test("every backup links to the analysis of its restore", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    const links = screen.getAllByRole("link", {name: "Ripristina"});
    expect(links[1]).toHaveAttribute("href", `/bin-table/restore?backup=${encodeURIComponent(older.blob_name)}`);
});

test("the date filters are sent to the server", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.change(screen.getByLabelText("Dal"), {target: {value: "2026-12-01"}});
    await waitFor(() => expect(api.listBackups).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), "2026-12-01", ""));
    fireEvent.change(screen.getByLabelText("Al"), {target: {value: "2026-12-31"}});
    await waitFor(() => expect(api.listBackups).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), "2026-12-01", "2026-12-31"));
});

test("a manual backup is taken after the confirmation and the list is reloaded", async () => {
    (api.createBackup as jest.Mock).mockResolvedValue(backup("manual", "2026-12-11T09:00:00Z"));
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.click(screen.getByText("Backup manuale"));
    fireEvent.change(await screen.findByLabelText("Etichetta del backup"), {target: {value: "prima del fine settimana"}});
    fireEvent.click(screen.getByText("Conferma e applica"));

    await waitFor(() => expect(api.createBackup).toHaveBeenCalledWith(expect.anything(), expect.anything(), "prima del fine settimana"));
    await waitFor(() => expect(api.listBackups).toHaveBeenCalledTimes(2));
});

test("a failing list shows the error and an empty list says so", async () => {
    (api.listBackups as jest.Mock).mockRejectedValueOnce(new Error("500"));
    const {unmount} = renderPage();
    await waitFor(() => expect(notify.notifyError).toHaveBeenCalledWith("boom"));
    expect(screen.queryByTestId("bin-table-backups-error")).toBeNull();
    unmount();

    (api.listBackups as jest.Mock).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/Nessun backup nel periodo/)).toBeInTheDocument();
});

test("restore is an icon link, not a word", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    const link = screen.getAllByRole("link", {name: "Ripristina"})[0];
    expect(link.querySelector("svg")).not.toBeNull();
    expect(link).toHaveTextContent("");
});

test("the manual backup asks for a label without naming the environment", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.click(screen.getByText("Backup manuale"));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).not.toHaveTextContent(/ambiente|weuafm/i);
    expect(api.fetchInfo).not.toHaveBeenCalled();
});

test("a reader sees the backups but can neither take a manual one nor start a restore", async () => {
    mockAccounts = mockReader;
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    expect(screen.getByText("Backup manuale")).toBeDisabled();
    expect(screen.queryByRole("link", {name: "Ripristina"})).toBeNull();
    expect(screen.getAllByLabelText("Ripristina")[0]).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/sola lettura/i)).toBeInTheDocument();
});

test("a manual backup raises a success toast", async () => {
    (api.createBackup as jest.Mock).mockResolvedValue(older);
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    fireEvent.click(screen.getByText("Backup manuale"));
    fireEvent.click(await screen.findByText("Conferma e applica"));

    await waitFor(() => expect(notify.notifySuccess).toHaveBeenCalledWith("Backup creato."));
});

/** `count` backups, one per minute, so that the newest is "backup 1". */
const manyBackups = (count: number) => Array.from({length: count}, (_, index) =>
    backup("manual", new Date(Date.UTC(2026, 11, 10, 8, count - index)).toISOString().replace(".000", ""), {label: `backup ${count - index}`}));

test("a long list is split in pages of 20, newest first", async () => {
    (api.listBackups as jest.Mock).mockResolvedValue(manyBackups(45));
    renderPage();

    await screen.findByText("backup 45");
    expect(screen.getAllByTestId("backup-operation")).toHaveLength(20);
    expect(screen.queryByText("backup 25")).toBeNull();

    fireEvent.click(screen.getByText("2"));
    expect(await screen.findByText("backup 25")).toBeInTheDocument();
    expect(screen.queryByText("backup 45")).toBeNull();

    fireEvent.click(screen.getByText("3"));
    await screen.findByText("backup 5");
    expect(screen.getAllByTestId("backup-operation")).toHaveLength(5);
    // paging is done on the list already loaded: no new call to the server
    expect(api.listBackups).toHaveBeenCalledTimes(1);
});

test("changing a date filter goes back to the first page", async () => {
    (api.listBackups as jest.Mock).mockResolvedValue(manyBackups(45));
    renderPage();
    await screen.findByText("backup 45");
    fireEvent.click(screen.getByText("2"));
    await screen.findByText("backup 25");

    fireEvent.change(screen.getByLabelText("Dal"), {target: {value: "2026-12-01"}});

    expect(await screen.findByText("backup 45")).toBeInTheDocument();
});

test("a short list shows no pages", async () => {
    renderPage();
    await screen.findByText("psp di dicembre.xlsx");

    expect(screen.queryByText("2")).toBeNull();
    expect(document.querySelector(".pagination")).toBeNull();
});
