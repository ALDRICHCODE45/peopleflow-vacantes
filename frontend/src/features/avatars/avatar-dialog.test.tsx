import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyActionResult } from "@/components/feedback/notify";
import { backToInitialsAction, chooseAvatarAction } from "./actions";
import type { Mine } from "./model";
import { AvatarDialog, type Draft } from "./ui/avatar-dialog";
import { toKeep, workshop } from "./workshop";

vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
vi.mock("./actions", () => ({ chooseAvatarAction: vi.fn(), backToInitialsAction: vi.fn() }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
/** A small library: two kinds of face, and only the second one with beard. */
const library = vi.hoisted(() => ({
  options: (t: string) => ({ t: ["tF", "tM"], face: ["f1", "f2"], expr: ["smile", "wink", "talk_a"], tone: [1, 2, 3], eye: ["darkbrown", "green"], hair: t === "tF" ? ["bald", "long_wavy"] : ["bald", "side_part", "afro_short"], hair_color: ["black", "ginger"], beard: t === "tF" ? ["none"] : ["none", "full"], glasses: ["none", "round"], hat: ["none", "cap"], cloth: ["tee", "hoodie"], cloth_color: ["white", "red"], bg: [] }),
  select: (_seed: string, recipe: object) => recipe,
}));
vi.mock("./workshop", () => ({ workshop: vi.fn(), drawn: vi.fn(async (_library: unknown, recipe: object, size: number) => `blob:${size}:${JSON.stringify(recipe)}`), toKeep: vi.fn(async () => "UE5H"), closeWorkshop: vi.fn() }));

const saved = vi.fn(), made: Mine = { background: "mint", face: null, version: "abc", recipe: { t: "tM", face: "f1", expr: "smile", tone: 2, eye: "green", hair: "afro_short", hair_color: "black", beard: "none", glasses: "none", hat: "none", cloth: "tee", cloth_color: "red" } };
const people = [{ user_id: "olga", name: "Olga Dueña", background: "pink", face: "p003", version: null }];
function Window({ mine = null }: { mine?: Mine | null }) {
  const [open, setOpen] = useState(true), [draft] = useState<{ current: Draft | null }>({ current: null });
  return <><button type="button" onClick={() => setOpen(true)}>Abrir</button><AvatarDialog open={open} onOpenChange={setOpen} user={{ id: "me", name: "Rafa Reclutador" }} mine={mine} people={people} draft={draft} onSaved={saved} /></>;
}
const radio = (name: string) => screen.getByRole("radio", { name }), button = (name: string) => screen.getByRole("button", { name });

// jsdom has no PointerEvent, and the radios of the library click with one.
if (!("PointerEvent" in window)) Object.assign(window, { PointerEvent: MouseEvent });

afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); vi.mocked(workshop).mockResolvedValue(library as never); vi.mocked(chooseAvatarAction).mockResolvedValue({ ok: true, data: made }); vi.mocked(backToInitialsAction).mockResolvedValue({ ok: true, data: null }); });

describe("one of the gallery", () => {
  it("starts with the initials, and nothing to save until something changes", async () => {
    render(<Window />);
    expect(radio("Mis iniciales")).toBeChecked();
    expect(button("Guardar")).toBeDisabled();
    fireEvent.click(radio("Capibara")); fireEvent.click(radio("Durazno")); fireEvent.click(button("Guardar"));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(made));
    expect(chooseAvatarAction).toHaveBeenCalledWith({ background: "peach", face: "s-moss-capybara" });
    expect(workshop).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
  it("says that a colleague has it, and lets choose it", () => {
    render(<Window />);
    fireEvent.click(radio("Persona 3"));
    expect(screen.getByText("Olga también lo usa. Puedes elegirlo igual.")).toBeInTheDocument();
    expect(button("Guardar")).toBeEnabled();
  });
  it("goes back to the initials", async () => {
    render(<Window mine={{ background: "blue", face: "p001", version: null, recipe: null }} />);
    fireEvent.click(radio("Mis iniciales")); fireEvent.click(button("Guardar"));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(null));
    expect(backToInitialsAction).toHaveBeenCalledOnce();
  });
  it("keeps what was chosen when it could not be saved", async () => {
    vi.mocked(chooseAvatarAction).mockRejectedValue(new Error("offline"));
    render(<Window />);
    fireEvent.click(radio("Zorro")); fireEvent.click(button("Guardar"));
    expect(await screen.findByText("No se guardó. Revisa tu conexión y vuelve a intentar.")).toHaveRole("alert");
    expect(notifyActionResult).not.toHaveBeenCalled();
    expect(radio("Zorro")).toBeChecked();
    expect(button("Guardar")).toBeEnabled();
    expect(saved).not.toHaveBeenCalled();
  });
});

describe("one made by pieces", () => {
  it("is still theirs while they only look at the list", async () => {
    render(<Window mine={{ ...made, recipe: { t: "tM", face: "gone" } }} />);
    fireEvent.click(screen.getByRole("tab", { name: "Elegir uno" }));
    expect(screen.queryByRole("radio", { checked: true, name: /Persona|iniciales/ })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Así te ven" }).querySelector("img")).toBeInTheDocument();
    expect(button("Guardar")).toBeDisabled();
  });
  it("starts from the face that was chosen, and keeps its recipe and its picture", async () => {
    render(<Window />);
    fireEvent.click(radio("Persona 1")); fireEvent.click(button("Cambiarle algo"));
    fireEvent.click(await screen.findByRole("radio", { name: "Sin cabello" })); fireEvent.click(button("Lentes"));
    fireEvent.click(await screen.findByRole("radio", { name: "Redondos" })); fireEvent.click(button("Guardar"));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    const [choice] = vi.mocked(chooseAvatarAction).mock.calls[0];
    expect(choice).toMatchObject({ picture: "UE5H", recipe: { t: "tF", hair: "bald", glasses: "round", beard: "none" } });
    expect(vi.mocked(toKeep).mock.calls[0][1]).toEqual((choice as { recipe: object }).recipe);
  });
  it("changes with the kind of face what does not exist for it", async () => {
    render(<Window mine={{ ...made, recipe: { ...made.recipe!, beard: "full" } }} />);
    expect(await screen.findByRole("radio", { name: "Afro corto" })).toBeChecked();
    expect(button("Barba")).toBeInTheDocument();
    fireEvent.click(button("Cara")); fireEvent.click(await screen.findByRole("radio", { name: "Femeninos" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Barba" })).not.toBeInTheDocument());
    fireEvent.click(button("Cabello"));
    expect(radio("Largo ondulado")).toBeChecked();
    fireEvent.click(button("Gesto"));
    expect(screen.getAllByRole("radio").map(one => one.textContent)).not.toContain("talk_a");
  });
  it("comes back as it was when the window closes by accident, and not after «Cancelar»", async () => {
    render(<Window mine={made} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Pelirrojo" }));
    fireEvent.click(button("Cerrar"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(button("Abrir"));
    expect(await screen.findByRole("radio", { name: "Pelirrojo" })).toBeChecked();
    fireEvent.click(button("Cancelar"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(button("Abrir"));
    expect(await screen.findByRole("radio", { name: "Negro" })).toBeChecked();
    expect(button("Guardar")).toBeDisabled();
  });
  it("offers to try again when the pieces do not arrive", async () => {
    vi.mocked(workshop).mockRejectedValueOnce(new Error("offline"));
    render(<Window />);
    fireEvent.click(screen.getByRole("tab", { name: "Armar el mío" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("radio", { name: "Sin cabello" })).toBeInTheDocument();
  });
});
