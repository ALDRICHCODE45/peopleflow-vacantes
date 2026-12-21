import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
vi.mock("./actions", () => ({ listStakeholderInvitationsAction: vi.fn(), createStakeholderInvitationAction: vi.fn(), revokeStakeholderInvitationAction: vi.fn() }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
import { createStakeholderInvitationAction, listStakeholderInvitationsAction, revokeStakeholderInvitationAction } from "./actions";
import { notifyActionResult } from "@/components/feedback/notify";
import { StakeholderInvitationsCard } from "./invitations-card";
import { createdInvitation, invitationId, ownerUserId, pendingInvitation, secondInvitationId, urlToken } from "./test-fixtures";

const owner = { user: { id: ownerUserId, full_name: "Sofía Ramírez" } };
const link = `${window.location.origin}/empresa/invitacion/${urlToken}`;
const writeText = vi.fn<(value: string) => Promise<void>>();
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-07T16:42:00Z") });
  // jsdom has no PointerEvent; the role picker (Base UI radio) dispatches one on click.
  vi.stubGlobal("PointerEvent", MouseEvent);
});
/** user-event installs its own clipboard stub on setup; the browser double replaces it afterwards. */
function setupUser() {
  const user = userEvent.setup({ advanceTimers: () => {} });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  return user;
}
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const mount = (stakeholderCount = 0) => render(<StakeholderInvitationsCard members={[owner]} stakeholderCount={stakeholderCount} />);
/** Opens the create dialog from the card and submits it (the note and the role are optional). */
async function create(user: ReturnType<typeof setupUser>, note?: string, role?: "Reclutador" | "Stakeholder") {
  await user.click(await screen.findByRole("button", { name: "Crear enlace de invitación" }));
  const dialog = await screen.findByRole("dialog", { name: "Nueva invitación" });
  if (role !== undefined) await user.click(within(dialog).getByRole("radio", { name: role }));
  if (note !== undefined) await user.type(within(dialog).getByLabelText("Para quién es (opcional)"), note);
  await user.click(within(dialog).getByRole("button", { name: "Crear enlace" }));
  return dialog;
}
const many = (count: number) => Array.from({ length: count }, (_, i) => pendingInvitation({ id: `80000000-0000-4000-8000-${String(i).padStart(12, "0")}` }));

it("explains both roles and offers one entry when there are no stakeholders nor invitations", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  mount();
  expect(await screen.findByRole("heading", { name: "Aún no invitas a nadie" })).toBeInTheDocument();
  expect(screen.getByText("Crea un enlace para un reclutador o un stakeholder y envíaselo.")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Crear enlace de invitación" })).toHaveLength(1);
});

it("stacks the create action under the title on phones and describes what each role does", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [pendingInvitation()] });
  mount(1);
  const button = await screen.findByRole("button", { name: "Crear enlace de invitación" });
  expect(document.querySelector("[data-slot='card-header']")).toHaveClass("max-sm:grid-cols-1");
  expect(button.closest("[data-slot='card-action']")).toHaveClass("max-sm:col-start-1", "max-sm:row-start-auto", "max-sm:justify-self-stretch");
  expect(button).toHaveClass("max-sm:w-full");
  expect(screen.getByRole("heading", { name: "Invitar por enlace" })).toBeInTheDocument();
  expect(screen.getByText("Invita a reclutadores, que trabajan las vacantes que les asignes, o a stakeholders, que ven Métricas y los documentos de las vacantes en solo lectura.")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Stakeholders" })).toBeNull();
});

it("lists pending invitations by creation date, creator resolved from members, expiry and count of 20", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [pendingInvitation(), pendingInvitation({ id: secondInvitationId, created_by: "10000000-0000-4000-8000-0000000000ff", created_at: "2026-11-07T16:42:00Z", expires_at: "2026-11-14T16:42:00Z" })] });
  mount(1);
  const table = await screen.findByRole("table", { name: "Invitaciones pendientes" });
  const rows = within(table).getAllByRole("row").slice(1);
  expect(within(rows[0]).getByText("5 nov 2026, 09:14")).toBeInTheDocument();
  expect(within(rows[0]).getByText("Sofía Ramírez")).toBeInTheDocument();
  expect(within(rows[0]).getByText("12 nov 2026")).toBeInTheDocument();
  expect(within(rows[0]).getByText("en 5 días")).toBeInTheDocument();
  expect(within(rows[1]).getByText("Ex miembro")).toBeInTheDocument();
  expect(screen.getByText("2 de 20")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Revocar invitación de stakeholder del 5 nov 2026, 09:14" })).toBeInTheDocument();
  expect(screen.getByText("Por seguridad el enlace no se vuelve a mostrar. Si se perdió, revoca la invitación y crea otra. Quitar a alguien se hace desde «Acciones» en la lista de miembros.")).toBeInTheDocument();
  expect(document.body.textContent).not.toContain(urlToken);
});

it("disables creation at 20 pending invitations and keeps the reason visible next to the button", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: many(20) });
  mount(1);
  const button = await screen.findByRole("button", { name: "Crear enlace de invitación" });
  expect(button).toBeDisabled();
  const reason = screen.getByText("Tienes 20 invitaciones pendientes, el máximo. Revoca alguna que ya no uses para crear otra.");
  expect(button).toHaveAttribute("aria-describedby", reason.closest("[id]")!.id);
});

it("shows the link once with an honest copy button, then refreshes the list", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValueOnce({ ok: true, items: [] }).mockResolvedValue({ ok: true, items: [pendingInvitation({ id: invitationId, created_at: "2026-11-07T16:42:00Z" })] });
  vi.mocked(createStakeholderInvitationAction).mockResolvedValue({ ok: true, invitation: createdInvitation() });
  writeText.mockResolvedValue();
  const user = setupUser();
  mount();
  await create(user);
  const dialog = await screen.findByRole("dialog", { name: "Copia el enlace ahora" });
  expect(within(dialog).getByText("Por seguridad no lo volveremos a mostrar. Envíalo por WhatsApp o chat a la persona que quieres invitar. Sirve una sola vez y vence el 14 nov 2026 a las 10:42.")).toBeInTheDocument();
  expect(within(dialog).getByLabelText("Enlace de invitación")).toHaveValue(link);
  expect(within(dialog).getByText("Quien use este enlace verá las métricas de toda la empresa, los documentos de las vacantes y los nombres de candidatos en el detalle auditado.")).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Copiar enlace" }));
  expect(writeText).toHaveBeenCalledExactlyOnceWith(link);
  expect(await within(dialog).findByText("Enlace copiado. Pégalo en el mensaje para la persona invitada.")).toBeInTheDocument();
  await waitFor(() => expect(listStakeholderInvitationsAction).toHaveBeenCalledTimes(2));
  expect(await screen.findByText("Nueva")).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Listo, ya lo copié" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(document.body.textContent).not.toContain(urlToken);
  expect(createStakeholderInvitationAction).toHaveBeenCalledExactlyOnceWith({ role: "stakeholder" });
});

it("says so when the browser refuses to copy and leaves the link selected", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  vi.mocked(createStakeholderInvitationAction).mockResolvedValue({ ok: true, invitation: createdInvitation() });
  writeText.mockRejectedValue(new Error("denied"));
  const user = setupUser();
  mount();
  await create(user);
  const dialog = await screen.findByRole("dialog", { name: "Copia el enlace ahora" });
  await user.click(within(dialog).getByRole("button", { name: "Copiar enlace" }));
  expect(await within(dialog).findByText("No se pudo copiar. El enlace quedó seleccionado: cópialo con Ctrl+C.")).toBeInTheDocument();
  const input = within(dialog).getByLabelText("Enlace de invitación") as HTMLInputElement;
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, link.length]);
  expect(within(dialog).queryByText(/Enlace copiado/)).toBeNull();
});

it("reports the 422 limit without showing a link and re-reads the list", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  vi.mocked(createStakeholderInvitationAction).mockResolvedValue({ ok: false, reason: "limit_reached", reference: { status: 422, code: "invitation_limit_reached" } });
  const user = setupUser();
  mount();
  await create(user);
  expect(await screen.findByText("Llegaste al máximo de 20 invitaciones pendientes. Revoca alguna para crear otra.")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(listStakeholderInvitationsAction).toHaveBeenCalledTimes(2);
  expect(notifyActionResult).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "No se creó el enlace", reference: expect.objectContaining({ status: 422, code: "invitation_limit_reached" }) }));
});

it("never claims a link on an uncertain create and tells the owner how to recover", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  vi.mocked(createStakeholderInvitationAction).mockResolvedValue({ ok: false, reason: "no_response", reference: {} });
  const user = setupUser();
  mount();
  await create(user);
  expect(await screen.findByText("No pudimos confirmar si se creó el enlace. Si aparece una invitación nueva en la lista, revócala y crea otra.")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(createStakeholderInvitationAction).toHaveBeenCalledTimes(1);
  expect(listStakeholderInvitationsAction).toHaveBeenCalledTimes(2);
});

it("revokes only after confirming, then re-reads the list", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValueOnce({ ok: true, items: [pendingInvitation()] }).mockResolvedValue({ ok: true, items: [] });
  vi.mocked(revokeStakeholderInvitationAction).mockResolvedValue({ ok: true });
  const user = setupUser();
  mount(1);
  await user.click(await screen.findByRole("button", { name: "Revocar invitación de stakeholder del 5 nov 2026, 09:14" }));
  const dialog = screen.getByRole("alertdialog");
  expect(within(dialog).getByRole("heading", { name: "¿Revocar la invitación de stakeholder del 5 nov 2026, 09:14?" })).toBeInTheDocument();
  expect(within(dialog).getByText("El enlace deja de funcionar de inmediato. Si la persona todavía no se une, tendrás que enviarle uno nuevo.")).toBeInTheDocument();
  expect(revokeStakeholderInvitationAction).not.toHaveBeenCalled();
  await user.click(within(dialog).getByRole("button", { name: "Revocar invitación" }));
  expect(revokeStakeholderInvitationAction).toHaveBeenCalledExactlyOnceWith(invitationId);
  expect(await screen.findByText("Invitación revocada")).toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "No hay invitaciones pendientes" })).toBeInTheDocument();
});

it("cancelling a revocation writes nothing", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [pendingInvitation()] });
  const user = setupUser();
  mount(1);
  await user.click(await screen.findByRole("button", { name: "Revocar invitación de stakeholder del 5 nov 2026, 09:14" }));
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
  expect(revokeStakeholderInvitationAction).not.toHaveBeenCalled();
  expect(screen.getByText("Sofía Ramírez")).toBeInTheDocument();
  expect(listStakeholderInvitationsAction).toHaveBeenCalledTimes(1);
});

it("keeps the invitation and says so when a revocation fails", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [pendingInvitation()] });
  vi.mocked(revokeStakeholderInvitationAction).mockResolvedValue({ ok: false, reason: "forbidden", reference: { status: 403 } });
  const user = setupUser();
  mount(1);
  await user.click(await screen.findByRole("button", { name: "Revocar invitación de stakeholder del 5 nov 2026, 09:14" }));
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Revocar invitación" }));
  expect(await screen.findByText("No se revocó la invitación")).toBeInTheDocument();
  expect(notifyActionResult).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "No se revocó la invitación", description: "Solo la persona dueña de la cuenta puede revocar invitaciones. El enlace sigue activo." }));
  expect(screen.getByText("Sofía Ramírez")).toBeInTheDocument();
});

it("offers a retry when the list cannot be read", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValueOnce({ ok: false, reason: "server_error", reference: { status: 500 } }).mockResolvedValue({ ok: true, items: [] });
  const user = setupUser();
  mount();
  expect(await screen.findByText("No pudimos cargar las invitaciones. Es seguro reintentar.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByRole("heading", { name: "Aún no invitas a nadie" })).toBeInTheDocument();
});

it("D11: the create dialog sends the trimmed note only when filled, and an empty one sends nothing", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  vi.mocked(createStakeholderInvitationAction).mockResolvedValue({ ok: true, invitation: createdInvitation({ note: "Para Luis" }) });
  const user = setupUser();
  mount();
  await create(user, "  Para Luis  ");
  await screen.findByRole("dialog", { name: "Copia el enlace ahora" });
  expect(createStakeholderInvitationAction).toHaveBeenCalledExactlyOnceWith({ role: "stakeholder", note: "Para Luis" });
  expect(screen.queryByRole("dialog", { name: "Nueva invitación" })).toBeNull();
});
it("D11: validates the note on the client (1..80, no control characters) without calling the action", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  const user = setupUser();
  mount();
  const dialog = await create(user, "a".repeat(81));
  expect(await within(dialog).findByText("Usa 80 caracteres o menos.")).toBeInTheDocument();
  expect(within(dialog).getByLabelText("Para quién es (opcional)")).toBeInvalid();
  expect(createStakeholderInvitationAction).not.toHaveBeenCalled();
  await user.clear(within(dialog).getByLabelText("Para quién es (opcional)"));
  await user.type(within(dialog).getByLabelText("Para quién es (opcional)"), "ok");
  expect(within(dialog).queryByText("Usa 80 caracteres o menos.")).toBeNull();
});
it("D11: maps the backend's 400 note error onto the field and keeps the dialog open to fix it", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  vi.mocked(createStakeholderInvitationAction).mockResolvedValue({ ok: false, reason: "invalid_note", reference: { status: 400, code: "validation_error" } });
  const user = setupUser();
  mount();
  const dialog = await create(user, "Luis");
  expect(await within(dialog).findByText("La nota no es válida. Escribe entre 1 y 80 caracteres, sin saltos de línea.")).toBeInTheDocument();
  expect(within(dialog).getByLabelText("Para quién es (opcional)")).toBeInvalid();
  expect(screen.getByRole("dialog", { name: "Nueva invitación" })).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Crear enlace" })).toBeEnabled();
});
it("D11: cancelling the create dialog writes nothing", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  const user = setupUser();
  mount();
  await user.click(await screen.findByRole("button", { name: "Crear enlace de invitación" }));
  await user.click(within(await screen.findByRole("dialog", { name: "Nueva invitación" })).getByRole("button", { name: "Cancelar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(createStakeholderInvitationAction).not.toHaveBeenCalled();
});
it("D11: pending rows show the note and fall back to the date alone when there is none (note absent or null)", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [
    pendingInvitation({ note: "Para Luis, Dirección" }),
    pendingInvitation({ id: secondInvitationId, note: null, created_at: "2026-11-07T16:42:00Z" }),
    pendingInvitation({ id: "80000000-0000-4000-8000-000000000003", created_at: "2026-11-06T16:42:00Z" }),
  ] });
  mount(1);
  const rows = (await screen.findAllByRole("row")).slice(1);
  expect(within(rows[0]).getByText("Para Luis, Dirección")).toBeInTheDocument();
  expect(within(rows[0]).getByText("5 nov 2026, 09:14")).toBeInTheDocument();
  expect(within(rows[1]).getByText("7 nov 2026, 10:42")).toBeInTheDocument();
  expect(within(rows[1]).queryByText(/Para Luis/)).toBeNull();
  expect(within(rows[2]).getByText("6 nov 2026, 10:42")).toBeInTheDocument();
});
it("S6: the create dialog offers the role (stakeholder by default) and sends the recruiter role with the note", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  vi.mocked(createStakeholderInvitationAction).mockResolvedValue({ ok: true, invitation: createdInvitation({ role: "recruiter" }) });
  const user = setupUser();
  mount();
  await user.click(await screen.findByRole("button", { name: "Crear enlace de invitación" }));
  const dialog = await screen.findByRole("dialog", { name: "Nueva invitación" });
  const group = within(dialog).getByRole("radiogroup", { name: "Rol" });
  expect(within(group).getByRole("radio", { name: "Stakeholder" })).toBeChecked();
  expect(within(group).getByRole("radio", { name: "Reclutador" })).not.toBeChecked();
  expect(within(group).getByText("Ve Métricas y los documentos de las vacantes en solo lectura.")).toBeInTheDocument();
  expect(within(group).getByText("Crea vacantes y trabaja las que le asignes.")).toBeInTheDocument();
  await user.click(within(group).getByRole("radio", { name: "Reclutador" }));
  await user.type(within(dialog).getByLabelText("Para quién es (opcional)"), "Ana");
  await user.click(within(dialog).getByRole("button", { name: "Crear enlace" }));
  expect(createStakeholderInvitationAction).toHaveBeenCalledExactlyOnceWith({ role: "recruiter", note: "Ana" });
});
it("S6: warns that a recruiter link joins as a recruiter, instead of the stakeholder text", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [] });
  vi.mocked(createStakeholderInvitationAction).mockResolvedValue({ ok: true, invitation: createdInvitation({ role: "recruiter" }) });
  const user = setupUser();
  mount();
  await create(user, undefined, "Reclutador");
  const dialog = await screen.findByRole("dialog", { name: "Copia el enlace ahora" });
  expect(within(dialog).getByText("Quien use este enlace se unirá como reclutador: podrá crear vacantes y verá los candidatos de las vacantes a las que lo asignes.")).toBeInTheDocument();
  expect(within(dialog).queryByText(/verá las métricas de toda la empresa/)).toBeNull();
  expect(createStakeholderInvitationAction).toHaveBeenCalledExactlyOnceWith({ role: "recruiter" });
});
it("S6: lists the role of each pending invitation in its own column (stakeholder when absent or null) and names it on revoke", async () => {
  vi.mocked(listStakeholderInvitationsAction).mockResolvedValue({ ok: true, items: [
    pendingInvitation({ role: "recruiter" }),
    pendingInvitation({ id: secondInvitationId, role: null, created_at: "2026-11-07T16:42:00Z" }),
    pendingInvitation({ id: "80000000-0000-4000-8000-000000000003", created_at: "2026-11-06T16:42:00Z" }),
  ] });
  const user = setupUser();
  mount(1);
  const table = await screen.findByRole("table", { name: "Invitaciones pendientes" });
  expect(within(table).getByRole("columnheader", { name: "Rol" })).toBeInTheDocument();
  const rows = within(table).getAllByRole("row").slice(1);
  expect(within(rows[0]).getByText("Reclutador")).toHaveAttribute("data-slot", "badge");
  expect(within(rows[1]).getByText("Stakeholder")).toHaveAttribute("data-slot", "badge");
  expect(within(rows[2]).getByText("Stakeholder")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Revocar invitación de reclutador del 5 nov 2026, 09:14" }));
  expect(within(screen.getByRole("alertdialog")).getByRole("heading", { name: "¿Revocar la invitación de reclutador del 5 nov 2026, 09:14?" })).toBeInTheDocument();
});
