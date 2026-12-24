import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { IdentityState } from "@/features/identity/identity-session";
import type { Lifecycle, LifecycleAction } from "@/features/vacancy-lifecycle/model";

const { session, getLifecycleAction, signOut, steps } = vi.hoisted(() => {
  const steps: string[] = [];
  return {
    steps,
    session: { current: { status: "loading" } as Partial<IdentityState> },
    getLifecycleAction: vi.fn(),
    signOut: vi.fn<(url: string) => Promise<void>>(async () => { steps.push("signOut"); }),
  };
});
vi.mock("@/features/identity/role-hint", async (original) => ({ ...(await original<typeof import("@/features/identity/role-hint")>()), clearRoleHint: () => { steps.push("clearRoleHint"); } }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => session.current }));
vi.mock("@/features/vacancy-lifecycle/actions", () => ({ getLifecycleAction, transitionLifecycleAction: vi.fn() }));
vi.mock("@/features/candidate-applications/actions", () => ({ loadApplicationsAction: vi.fn(() => new Promise(() => {})) }));
vi.mock("@/features/saved-vacancies/actions", () => ({ loadSavedJobIdsAction: vi.fn(() => new Promise(() => {})), saveJobAction: vi.fn(), removeSavedJobAction: vi.fn() }));
vi.mock("@/lib/audit/sign-out", () => ({ signOutWithAudit: signOut }));
// Base UI positioning cannot settle in jsdom (design rules §13.7); the real menu runs in tests/e2e/public-board-chrome.spec.ts.
vi.mock("@/components/ui/dropdown-menu", async () => (await import("@/components/data-table/test-menu")).menuDouble);
// The confirmation dialog is the panel's own (features/vacancy-lifecycle); here only its hand-off is observed.
vi.mock("@/features/vacancy-lifecycle/ui/lifecycle-action-dialog", () => ({
  LifecycleActionDialog: ({ action, snapshot, open }: { action: string; snapshot: { etag: string }; open: boolean }) => open ? <div role="dialog" aria-label={`dialog:${action}`} data-etag={snapshot.etag} /> : null,
}));
import { legacyDetail, vacancyDetail } from "../api/public-fixtures";
import type { PublicJobDetail } from "../types";
import { PublicJobDetailView } from "./PublicJobDetailView";
import { MobileApplyBar } from "../related/ui";
import { SessionHintProvider, type SessionHint } from "@/features/identity/session-hint";
import { takeCandidateReturn } from "@/features/identity/pending-return";
import { ROLE_HINT_COOKIE } from "@/features/identity/role-hint";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";

const id = vacancyDetail.id;
const title = vacancyDetail.title;
const user = { id: "user-1", full_name: "Mariana Ortiz", email: "mariana@example.test" };
// A fresh account per test: the per-account permission cache never leaks a read between tests.
let account = 0;
const as = (role: "candidate" | "recruiter" | null) => {
  session.current = { status: "ready", result: { ok: true, data: role === null ? { role: null, user: null } : { role, user: { ...user, id: `user-${++account}` } } } } as Partial<IdentityState>;
};
function lifecycle(allowed: LifecycleAction[]): { ok: true; data: Lifecycle; etag: string } {
  return { ok: true, etag: `"vl-${id}-v3"`, data: { publication: "published", process: "active", version: "3", published_at: "2026-12-01T12:00:00Z", paused_at: null, closed_at: null, close_reason: null, close_reason_note: null, process_finished_at: null, allowed_actions: allowed } };
}
const failure = (reason: string, status?: number) => ({ ok: false, reason, message: "x", reference: status ? { status } : {} });
function detail(job: PublicJobDetail = vacancyDetail as PublicJobDetail, hint?: SessionHint) {
  const view = <><PublicJobDetailView job={job} /><MobileApplyBar job={job} /></>;
  return render(hint ? <SessionHintProvider hint={hint}>{view}</SessionHintProvider> : view);
}
/** The reserved (empty, aria-hidden) owner slot: no link or button inside. */
const reservedSlot = () => {
  const slot = hero().querySelector("[data-owner-actions=reserved]");
  if (slot) { expect(slot).toHaveAttribute("aria-hidden", "true"); expect(slot.querySelectorAll("a, button")).toHaveLength(0); }
  return slot;
};
const hero = () => screen.getByRole("article").querySelector("[data-slot=card-header]") as HTMLElement;
const aside = () => screen.getByRole("complementary", { name: "Compensación y postulación" });
const ownerVerbs = () => ({
  edit: screen.queryByRole("link", { name: `Editar vacante ${title}` }),
  more: screen.queryByRole("button", { name: `Más acciones para ${title}` }),
  applicants: screen.queryAllByRole("link", { name: "Ver postulantes" }),
});

beforeEach(() => { getLifecycleAction.mockReset(); signOut.mockClear(); steps.length = 0; window.sessionStorage.clear(); session.current = { status: "loading" }; });
afterEach(cleanup);

describe("S2 owner actions on the detail", () => {
  it("lifecycle 200: «Editar vacante» and «⋯» in the title row, «Ver postulantes» in place of «Postularme», one read", async () => {
    as("recruiter"); getLifecycleAction.mockResolvedValue(lifecycle(["pause", "close"]));
    detail();
    const edit = await within(hero()).findByRole("link", { name: `Editar vacante ${title}` });
    expect(edit).toHaveTextContent("Editar vacante");
    expect(edit).toHaveAttribute("href", `/empresa/vacantes/borradores/${id}`);
    expect(within(hero()).getByRole("button", { name: `Más acciones para ${title}` })).toHaveAttribute("aria-haspopup", "menu");
    const applicants = within(aside()).getByRole("link", { name: "Ver postulantes" });
    expect(applicants).toHaveAttribute("href", `/empresa/vacantes/${id}/pipeline`);
    expect(within(screen.getByRole("region", { name: "Postulación móvil" })).getByRole("link", { name: "Ver postulantes" })).toHaveAttribute("href", `/empresa/vacantes/${id}/pipeline`);
    expect(screen.queryByRole("link", { name: /Postularme/ })).toBeNull();
    expect(screen.queryByText("Tu sesión es de empresa")).toBeNull();
    // The title row, the side card and the phone bar share one permission read.
    expect(getLifecycleAction).toHaveBeenCalledTimes(1);
    expect(getLifecycleAction).toHaveBeenCalledWith(id);
  });

  it.each([
    [["pause", "close"], ["Pausar publicación", "Abrir en mi panel"]],
    [["resume", "close"], ["Reanudar publicación", "Abrir en mi panel"]],
    [["close"], ["Abrir en mi panel"]],
    [[], ["Abrir en mi panel"]],
  ] as const)("«⋯» offers Pausar/Reanudar only from allowed_actions %j, never «Duplicar vacante»", async (allowed, items) => {
    as("recruiter"); getLifecycleAction.mockResolvedValue(lifecycle([...allowed]));
    detail();
    fireEvent.click(await screen.findByRole("button", { name: `Más acciones para ${title}` }));
    const menu = await screen.findByRole("menu");
    await waitFor(() => expect(within(menu).getAllByRole("menuitem").map(item => item.textContent)).toEqual(items));
    // L11 «Abrir en panel: Configuración de la vacante»: the panel's vacancy configuration (its first tab), not the pipeline.
    expect(within(menu).getByRole("menuitem", { name: "Abrir en mi panel" })).toHaveAttribute("href", `/empresa/vacantes/${id}/configuracion`);
    expect(document.body).not.toHaveTextContent("Duplicar");
  });

  it("another company's vacancy: the phone bar says so in short, with one action and no second heading", async () => {
    as("recruiter"); getLifecycleAction.mockResolvedValue(failure("not_found", 404));
    detail();
    const bar = screen.getByRole("region", { name: "Postulación móvil" });
    const change = await within(bar).findByRole("button", { name: "Cambiar de cuenta" });
    expect(change).toHaveAccessibleDescription("Tu sesión es de empresa Para postularte usa una cuenta de candidato.");
    expect(within(bar).queryByRole("heading", { name: "Tu sesión es de empresa" })).toBeNull();
    expect(within(bar).queryByRole("link", { name: /Postularme/ })).toBeNull();
    // The full notice stays in the side card, which the bar's presence hides below lg.
    expect(within(aside()).getByRole("heading", { name: "Tu sesión es de empresa" }).closest('[class*="has([data-pf-apply-bar])"]')).not.toBeNull();
  });

  it("opening «⋯» reads the lifecycle again (no local transition table) and «Pausar publicación» hands that snapshot to the panel's dialog", async () => {
    as("recruiter"); getLifecycleAction.mockResolvedValue(lifecycle(["pause"]));
    detail();
    fireEvent.click(await screen.findByRole("button", { name: `Más acciones para ${title}` }));
    await waitFor(() => expect(getLifecycleAction).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Pausar publicación" }));
    const dialog = await screen.findByRole("dialog", { name: "dialog:pause" });
    expect(dialog).toHaveAttribute("data-etag", `"vl-${id}-v3"`);
  });

  it.each([
    ["404", () => Promise.resolve(failure("not_found", 404))],
    ["403", () => Promise.resolve(failure("forbidden", 403))],
    ["team_access_ended", () => Promise.resolve(failure("forbidden", 403))],
    ["a server error", () => Promise.resolve(failure("server_error", 500))],
    ["a thrown action", () => Promise.reject(new Error("network"))],
  ])("lifecycle %s: nothing extra in the title row (only its empty footprint) and no «Ver postulantes»", async (_, outcome) => {
    as("recruiter"); getLifecycleAction.mockImplementation(outcome);
    detail();
    await within(aside()).findByText("Tu sesión es de empresa");
    const verbs = ownerVerbs();
    expect(verbs.edit).toBeNull(); expect(verbs.more).toBeNull(); expect(verbs.applicants).toHaveLength(0);
    // A recruiter keeps the slot's footprint (empty, hidden from assistive tech) from `sm` up: the desktop title row never
    // reflows when it resolves. Phones drop it (L11 «Hueco 390: Achicarlo en celular»): no empty band under the title.
    expect(reservedSlot()).not.toBeNull();
    expect(reservedSlot()!.className.split(/\s+/)).toContain("max-sm:hidden");
  });

  it("a legacy item is never asked about and gets nothing extra", () => {
    as("recruiter");
    detail(legacyDetail as PublicJobDetail);
    expect(getLifecycleAction).not.toHaveBeenCalled();
    const verbs = ownerVerbs();
    expect(verbs.edit).toBeNull(); expect(verbs.more).toBeNull(); expect(verbs.applicants).toHaveLength(0);
  });

  it.each([
    ["a visitor", () => { session.current = { status: "unauthenticated" }; }],
    ["a candidate", () => as("candidate")],
    ["an account without a role", () => as(null)],
    ["an unresolved session", () => { session.current = { status: "loading" }; }],
  ])("%s: no permission read, no owner verbs, «Postularme» kept", (_, arrange) => {
    arrange();
    detail();
    expect(getLifecycleAction).not.toHaveBeenCalled();
    const verbs = ownerVerbs();
    expect(verbs.edit).toBeNull(); expect(verbs.more).toBeNull(); expect(verbs.applicants).toHaveLength(0);
    expect(within(aside()).getByRole("link", { name: /Postularme/ })).toHaveAttribute("href", `/vacantes/${id}/postular`);
  });

  it.each([
    ["a visitor", () => { session.current = { status: "unauthenticated" }; }, null],
    ["a candidate", () => as("candidate"), null],
    ["an account without a role", () => as(null), null],
    ["an unresolved session without a role hint (a visitor's layout)", () => { session.current = { status: "loading" }; }, "none"],
    // L11 «Salto candidato: Sí, eliminarlo»: a known candidate never gets a reserved slot, so nothing shifts when it resolves.
    ["an unresolved session hinted as a candidate", () => { session.current = { status: "loading" }; }, "candidate"],
    ["a candidate hinted as a candidate", () => as("candidate"), "candidate"],
  ] as const)("%s: the title row keeps its full width (no owner slot at all)", (_, arrange, hint) => {
    arrange();
    detail(vacancyDetail as PublicJobDetail, hint ?? undefined);
    expect(hero().querySelector("[data-owner-actions]")).toBeNull();
  });

  it.each([["hinted as a recruiter", "recruiter"], ["without a hint provider", undefined]] as const)("an unresolved session %s reserves the slot (it may be a recruiter's), also on phones", (_, hint) => {
    session.current = { status: "loading" };
    detail(vacancyDetail as PublicJobDetail, hint);
    expect(reservedSlot()).not.toBeNull();
    expect(reservedSlot()!.className.split(/\s+/)).not.toContain("max-sm:hidden");
    expect(reservedSlot()).not.toHaveAttribute("data-role-hint-pending");
    expect(getLifecycleAction).not.toHaveBeenCalled();
  });

  it("from unresolved to owner the slot is the same element and keeps the final pair's size classes throughout", async () => {
    session.current = { status: "loading" };
    let resolve!: (value: unknown) => void;
    getLifecycleAction.mockReturnValue(new Promise(done => { resolve = done; }));
    const view = detail(vacancyDetail as PublicJobDetail, "recruiter");
    const sizes = (node: Element) => node.className.split(/\s+/).filter(token => /^(?:max-sm:)?(?:min-h|size|flex|h)-/.test(token)).sort();
    const [reservedEdit, reservedMore] = Array.from(reservedSlot()!.children);
    as("recruiter");
    view.rerender(<SessionHintProvider hint="recruiter"><PublicJobDetailView job={vacancyDetail as PublicJobDetail} /><MobileApplyBar job={vacancyDetail as PublicJobDetail} /></SessionHintProvider>);
    const slot = hero().querySelector("[data-owner-actions]")!;
    expect(slot).toHaveAttribute("aria-busy", "true");
    await act(async () => resolve(lifecycle(["pause"])));
    const edit = await within(slot as HTMLElement).findByRole("link", { name: `Editar vacante ${title}` });
    const more = within(slot as HTMLElement).getByRole("button", { name: `Más acciones para ${title}` });
    expect(sizes(reservedEdit)).toEqual(sizes(edit));
    expect(sizes(reservedMore)).toEqual(sizes(more));
    expect(reservedEdit).toHaveTextContent("Editar vacante");
  });

  it("while the permission resolves the title row and both apply slots hold their place, then fill without a swap of «Postularme»", async () => {
    as("recruiter");
    let resolve!: (value: unknown) => void;
    getLifecycleAction.mockReturnValue(new Promise(done => { resolve = done; }));
    detail();
    const slot = hero().querySelector("[data-owner-actions]") as HTMLElement;
    expect(slot).toHaveAttribute("aria-busy", "true");
    // Phones keep the pending footprint too: the own vacancy's pair then lands without moving anything (L11).
    expect(slot.className.split(/\s+/)).not.toContain("max-sm:hidden");
    // Same footprint as the final pair: a 40 px «Editar vacante» and a 40 px «⋯».
    expect(Array.from(slot.querySelectorAll("[data-slot=skeleton]")).map(node => node.className)).toEqual([expect.stringContaining("h-10"), expect.stringContaining("size-10")]);
    const placeholders = screen.getAllByTestId("apply-slot-pending");
    expect(placeholders).toHaveLength(2);
    placeholders.forEach(node => expect(node).toHaveClass("h-12"));
    expect(screen.queryByRole("link", { name: /Postularme/ })).toBeNull();
    expect(screen.queryByText("Tu sesión es de empresa")).toBeNull();
    await act(async () => resolve(lifecycle(["pause"])));
    await waitFor(() => expect(slot).not.toHaveAttribute("aria-busy"));
    expect(hero().querySelector("[data-owner-actions]")).toBe(slot);
    expect(screen.queryAllByTestId("apply-slot-pending")).toHaveLength(0);
    expect(within(slot).getByRole("link", { name: `Editar vacante ${title}` })).toBeVisible();
  });

  it("the preview never asks for permissions", () => {
    as("recruiter");
    render(<PublicJobDetailView job={{ ...vacancyDetail, company: null } as never} preview />);
    expect(getLifecycleAction).not.toHaveBeenCalled();
    expect(document.querySelector("[data-owner-actions]")).toBeNull();
  });
});

describe("S4 recruiter on another company's vacancy", () => {
  it("the side card explains the company session, logs out keeping the vacancy, and leads to the panel; the phone bar logs out the same way", async () => {
    as("recruiter"); getLifecycleAction.mockResolvedValue(failure("not_found", 404));
    detail();
    const card = aside();
    expect(await within(card).findByRole("heading", { name: "Tu sesión es de empresa" })).toBeVisible();
    expect(card).toHaveTextContent("Para postularte necesitas una cuenta de candidato con otro correo. Una cuenta de empresa no puede postularse a vacantes.");
    expect(within(card).getByRole("link", { name: "Ir a mi panel de empresa" })).toHaveAttribute("href", "/empresa/dashboard");
    expect(screen.queryByRole("link", { name: /Postularme/ })).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Cerrar sesión y postularme como candidato" }));
    // The /postular logout (T5): the Cognito logout ends a hosted session too; the login gets the vacancy back as `next`.
    await waitFor(() => expect(signOut).toHaveBeenCalledWith("/api/auth/cognito/logout?to=candidato"));
    expect(takeCandidateReturn()).toBe(`/vacantes/${id}/postular`);
    // The layout-only role hint leaves with the session (L11).
    expect(steps).toEqual(["clearRoleHint", "signOut"]);
    signOut.mockClear();
    fireEvent.click(await within(screen.getByRole("region", { name: "Postulación móvil" })).findByRole("button", { name: "Cambiar de cuenta" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledExactlyOnceWith("/api/auth/cognito/logout?to=candidato"));
    expect(takeCandidateReturn()).toBe(`/vacantes/${id}/postular`);
  });
});

// odd/tasks/public-board-chrome.md S7: the detail's HTML is cached at the CDN, so the server renders it the same for every
// viewer and the layout-only role hint (L11) is read in the browser: an inline script copies it onto <html> before the title
// row is parsed (CSS hides the reserved slot for a visitor or a known candidate before the first paint), and React swaps to
// the browser's value right after hydration.
describe("S7 role hint read in the browser", () => {
  const view = () => <SessionHintProvider><PublicJobDetailView job={vacancyDetail as PublicJobDetail} /></SessionHintProvider>;
  const HIDE = ["[html[data-pf-role-hint=none]_&]:hidden", "[html[data-pf-role-hint=candidate]_&]:hidden"];
  let root: Root | undefined;
  afterEach(() => {
    act(() => root?.unmount()); root = undefined;
    document.cookie = `${ROLE_HINT_COOKIE}=; Path=/; Max-Age=0`;
    document.documentElement.removeAttribute("data-pf-role-hint");
    document.body.innerHTML = "";
  });

  it("the server HTML is identical whatever the browser's cookies, with the pre-paint script and a pending reserved slot", () => {
    const anonymous = renderToString(view());
    document.cookie = `${ROLE_HINT_COOKIE}=recruiter; Path=/`;
    expect(renderToString(view())).toBe(anonymous);
    const host = document.createElement("div");
    host.innerHTML = anonymous;
    expect(host.querySelector("script")?.textContent).toContain("data-pf-role-hint");
    const twin = host.querySelector("[data-owner-actions=reserved]")!;
    expect(twin).toHaveAttribute("data-role-hint-pending");
    expect(twin.className.split(/\s+/)).toEqual(expect.arrayContaining(HIDE));
    // The script precedes the title row, so it has run when the slot is parsed.
    expect(host.querySelector("script")!.compareDocumentPosition(twin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([["candidate", "candidate", 0], ["no hint", null, 0], ["recruiter", "recruiter", 1]] as const)("%s: hidden before paint when it must be, then hydrates without errors to the browser's hint", async (_, role, slots) => {
    if (role) document.cookie = `${ROLE_HINT_COOKIE}=${role}; Path=/`;
    const host = document.createElement("div");
    host.innerHTML = renderToString(view());
    document.body.appendChild(host);
    new Function(host.querySelector("script")!.textContent!)();
    expect(document.documentElement.getAttribute("data-pf-role-hint")).toBe(role ?? "none");
    const recoverable = vi.fn();
    const consoleError = vi.spyOn(console, "error");
    await act(async () => { root = hydrateRoot(host, view(), { onRecoverableError: recoverable }); });
    expect(recoverable).not.toHaveBeenCalled();
    // Attribute mismatches only surface as a console error in development builds.
    expect(consoleError.mock.calls.flat().join(" ")).not.toMatch(/hydrat/i);
    consoleError.mockRestore();
    await waitFor(() => expect(host.querySelectorAll("[data-owner-actions]")).toHaveLength(slots));
    // After hydration the slot no longer depends on the <html> copy.
    for (const slot of host.querySelectorAll("[data-owner-actions]")) expect(slot).not.toHaveAttribute("data-role-hint-pending");
  });

  it("a client navigation renders the browser's hint from the first render (no pending slot)", () => {
    document.cookie = `${ROLE_HINT_COOKIE}=candidate; Path=/`;
    render(view());
    expect(hero().querySelector("[data-owner-actions]")).toBeNull();
  });
});
