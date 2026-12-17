import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
vi.mock("./vacancy-permissions-actions", () => ({ loadVacancyPermissionsAction: vi.fn() }));
vi.mock("@/features/saved-vacancies/actions", () => ({ loadSavedJobIdsAction: vi.fn(async () => ({ ok: true, data: { job_ids: [] } })), saveJobAction: vi.fn(), removeSavedJobAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {} }), usePathname: () => "/vacantes", useSearchParams: () => new URLSearchParams() }));
import { IdentityContext, type IdentityState } from "@/features/identity/identity-session";
import { JobsResults } from "@/features/jobs/components/JobsResults";
import { legacyDetail, listItem, vacancyDetail } from "@/features/jobs/api/public-fixtures";
import type { PublicJobItem } from "@/features/jobs/types";
import { loadVacancyPermissionsAction } from "./vacancy-permissions-actions";
import { vacancyPermissionBatches } from "./vacancy-permissions";

const load = vi.mocked(loadVacancyPermissionsAction);
const uuid = (n: number) => `0198f5a2-7c1b-7ddd-9c2e-${n.toString(16).padStart(12, "0")}`;
const vacancy = (id: string, title = `Vacante ${id.slice(-4)}`) => listItem({ ...vacancyDetail, id, title });
const own = vacancy(uuid(0xa1), "Analista de Nómina");
const other = vacancy(uuid(0xb2), "Diseñadora UX");
const legacy = listItem({ ...legacyDetail, id: uuid(0xc3) });
let accounts = 0;
function viewer(role: "recruiter" | "candidate" | null, status: IdentityState["status"] = "ready"): IdentityState {
  // A new account per test: the per-account cache never answers for another test.
  const id = `account-${++accounts}`;
  return { status, email: "r@example.test", retry() {}, update() {}, result: role === null && status !== "ready" ? undefined : { ok: true, data: { role, user: { id, email: "r@example.test", full_name: "Mariana" } } } as IdentityState["result"] };
}
function mount(state: IdentityState, items: PublicJobItem[] = [own, other, legacy]) {
  return render(<IdentityContext.Provider value={state}><JobsResults result={{ ok: true, data: { items, next_cursor: null } }} query={{}} /></IdentityContext.Provider>);
}
const card = (title: string) => screen.getByRole("heading", { level: 3, name: title }).closest("li")!;
const edit = (title: string) => screen.queryByRole("link", { name: `Editar vacante "${title}"` });

beforeEach(() => { load.mockReset(); });
afterEach(cleanup);

describe("T6: «Editar» on the list cards a recruiter can manage (S3, L8)", () => {
  it("shows an outlined «Editar» to the panel editor only on the recruiter's own cards; the others keep «Ver vacante» only", async () => {
    load.mockResolvedValue({ ok: true, ids: [own.id] });
    mount(viewer("recruiter"));
    const link = await screen.findByRole("link", { name: `Editar vacante "${own.title}"` });
    expect(link).toHaveAttribute("href", `/empresa/vacantes/borradores/${own.id}`);
    expect(link).toHaveTextContent("Editar");
    // Outlined (buttonVariants "outline"), never the primary fill of «Ver vacante».
    expect(link).toHaveClass("border-border", "bg-background");
    expect(link).not.toHaveClass("bg-primary");
    expect(within(card(own.title)).getByRole("link", { name: /Ver vacante/ })).toHaveAttribute("href", `/vacantes/${own.id}`);
    expect(edit(other.title)).toBeNull();
    expect(within(card(other.title)).getByRole("link", { name: /Ver vacante/ })).toBeVisible();
    expect(edit(legacy.title)).toBeNull();
    expect(screen.queryByRole("button", { name: /Guardar/ })).toBeNull();
  });
  it("asks only for `source:\"vacancy\"` ids, lowercased, once per page", async () => {
    load.mockResolvedValue({ ok: true, ids: [] });
    const upper = vacancy(uuid(0xd4).toUpperCase(), "Contadora");
    mount(viewer("recruiter"), [own, legacy, upper, other]);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(load).toHaveBeenCalledWith([own.id, uuid(0xd4), other.id]);
    expect(load.mock.calls[0][0]).not.toContain(legacy.id);
  });
  it("batches 51 ids into two calls of 50 and 1, and the last batch's answer still shows", async () => {
    const items = Array.from({ length: 51 }, (_, index) => vacancy(uuid(index + 1)));
    load.mockImplementation(async ids => ({ ok: true, ids: ids.includes(uuid(51)) ? [uuid(51)] : [] }));
    mount(viewer("recruiter"), items);
    expect(await screen.findByRole("link", { name: `Editar vacante "${items[50].title}"` })).toBeVisible();
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls.map(([ids]) => ids.length)).toEqual([50, 1]);
  });
  it.each([
    ["a visitor", () => viewer(null, "unauthenticated")],
    ["an unresolved session", () => viewer(null, "loading")],
    ["a candidate", () => viewer("candidate")],
    ["an account without a role", () => viewer(null)],
  ])("never asks for %s and shows no «Editar»", async (_, state) => {
    load.mockResolvedValue({ ok: true, ids: [own.id] });
    mount(state());
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(load).not.toHaveBeenCalled();
    expect(edit(own.title)).toBeNull();
  });
  it.each([
    ["a failed answer (401/403/any error)", () => load.mockResolvedValue({ ok: false })],
    ["a thrown action", () => load.mockRejectedValue(new Error("private"))],
  ])("%s hides every shortcut", async (_, arrange) => {
    arrange();
    mount(viewer("recruiter"));
    await waitFor(() => expect(load).toHaveBeenCalled());
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(edit(own.title)).toBeNull();
    expect(within(card(own.title)).getByRole("link", { name: /Ver vacante/ })).toBeVisible();
    expect(screen.queryByText(/private/)).toBeNull();
  });
  it("one failed batch hides every shortcut on the page", async () => {
    const items = Array.from({ length: 51 }, (_, index) => vacancy(uuid(index + 1)));
    load.mockImplementation(async ids => ids.length === 1 ? { ok: false } : { ok: true, ids: [uuid(1)] });
    mount(viewer("recruiter"), items);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(edit(items[0].title)).toBeNull();
  });
  it("reserves the shortcut's footprint while the answer is pending (no shift when it lands)", async () => {
    let finish!: (value: { ok: true; ids: string[] }) => void;
    load.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    mount(viewer("recruiter"));
    await waitFor(() => expect(load).toHaveBeenCalled());
    const reserved = card(own.title).querySelector("[data-owner-edit-pending]");
    expect(reserved).not.toBeNull();
    expect(reserved).toHaveAttribute("aria-hidden", "true");
    expect(reserved).toHaveClass("invisible");
    expect(card(legacy.title).querySelector("[data-owner-edit-pending]")).toBeNull();
    finish({ ok: true, ids: [own.id] });
    expect(await screen.findByRole("link", { name: `Editar vacante "${own.title}"` })).toBeVisible();
    expect(card(own.title).querySelector("[data-owner-edit-pending]")).toBeNull();
  });
});

describe("vacancyPermissionBatches", () => {
  it("keeps vacancy ids only, lowercased and de-duplicated, in chunks of at most 50", () => {
    const ids = Array.from({ length: 120 }, (_, index) => uuid(index));
    const batches = vacancyPermissionBatches([...ids.map(id => ({ id: id.toUpperCase(), source: "vacancy" as const })), { id: ids[0], source: "vacancy" }, { id: uuid(999), source: "legacy" }]);
    expect(batches.map(batch => batch.length)).toEqual([50, 50, 20]);
    expect(batches.flat()).toEqual(ids);
    expect(vacancyPermissionBatches([{ id: "not-a-uuid", source: "vacancy" }])).toEqual([]);
  });
});
