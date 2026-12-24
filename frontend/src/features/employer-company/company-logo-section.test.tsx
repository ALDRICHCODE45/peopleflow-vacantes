import "@testing-library/jest-dom/vitest";
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./logo-actions", () => ({ setCompanyLogoAction: vi.fn(), removeCompanyLogoAction: vi.fn(), loadSitePublishedAction: vi.fn() }));
// The transport is covered in logo-upload.test; here it only reports progress and a media id.
vi.mock("./logo-upload", async importOriginal => ({ ...await importOriginal<typeof import("./logo-upload")>(), uploadLogo: vi.fn(), readLogoImage: vi.fn() }));
vi.mock("@/features/company-site/editor/media/crop-image", () => ({ cropImage: vi.fn() }));
vi.mock("./adjust-logo", () => ({ adjustLogo: vi.fn() }));
vi.mock("@/components/brand/company-logo-fit", async importOriginal => ({ ...await importOriginal<typeof import("@/components/brand/company-logo-fit")>(), readLogoFit: vi.fn() }));
// jsdom has no layout: the cropper only reports a crop area.
vi.mock("react-easy-crop", () => ({
  default: ({ onCropComplete }: { onCropComplete: (area: unknown, pixels: unknown) => void }) => (
    <button type="button" onClick={() => onCropComplete({}, { x: 0, y: 0, width: 300, height: 300 })}>Encuadre de prueba</button>
  ),
}));
vi.mock("sileo", () => ({ sileo: { success: vi.fn(() => "s"), error: vi.fn(() => "e"), dismiss: vi.fn() } }));
import { sileo } from "sileo";
import { cropImage } from "@/features/company-site/editor/media/crop-image";
import { readLogoFit, type LogoFit } from "@/components/brand/company-logo-fit";
import type { UploadedMedia } from "@/features/company-site/media";
import { adjustLogo } from "./adjust-logo";
import { loadSitePublishedAction, removeCompanyLogoAction, setCompanyLogoAction } from "./logo-actions";
import { readLogoImage, uploadLogo, type LogoUploadOptions, type LogoUploadResult } from "./logo-upload";
import { CompanyLogoSection } from "./company-logo-section";

const company = { id: "c", name: "Aldrich Company", rfc: "ABC123456789", industry_id: "i", status: "active" as const, location: null, updated_at: "2026-10-20T12:00:00Z" };
const LOGO = "https://app.staging.peopleflow.tech/media/sitios/aaaaaaaa-1234-4123-8123-123456789abc";
const media: UploadedMedia = { id: "12345678-1234-4123-8123-123456789abc", kind: "logo", url: "/api/company/site/media/x", width: 512, height: 212, content_type: "image/png" };
const saved = { logo_url: `https://app.staging.peopleflow.tech/media/sitios/${media.id}`, logo_media_id: media.id, updated_at: "2026-12-12T10:00:00.123Z" };
const png = (name = "aldrich-logo.png", bytes = 38 * 1024, type = "image/png") => new File([new Uint8Array(bytes)], name, { type });
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }

let uploads: { file: File; options: LogoUploadOptions; done: (value: LogoUploadResult) => void }[] = [];
beforeEach(() => {
  vi.resetAllMocks();
  uploads = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  // Base UI's avatar preloads with `new Image()`; a decoded image loads at once.
  vi.stubGlobal("Image", class { complete = true; naturalWidth = 1; });
  URL.createObjectURL = vi.fn(() => "blob:logo-preview");
  URL.revokeObjectURL = vi.fn();
  vi.mocked(readLogoImage).mockResolvedValue({ naturalWidth: 512, naturalHeight: 212 } as HTMLImageElement);
  vi.mocked(uploadLogo).mockImplementation((file, options) => new Promise(done => { uploads.push({ file, options, done }); }));
  vi.mocked(loadSitePublishedAction).mockResolvedValue(false);
  vi.mocked(readLogoFit).mockReturnValue({ type: "solid-bg", color: "rgb(255, 255, 255)", contentBox: { top: 0.2, right: 0.2, bottom: 0.2, left: 0.2 } });
  vi.mocked(adjustLogo).mockImplementation(async (_image, _fit, _size, name) => new File([new Uint8Array(10)], name, { type: "image/png" }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function mount(props: { logo?: string; readOnly?: boolean } = {}) {
  const onSaved = vi.fn();
  const onRemoved = vi.fn();
  const view = render(<CompanyLogoSection company={{ ...company, ...(props.logo ? { logo_url: props.logo } : {}) }} readOnly={props.readOnly ?? false} onSaved={onSaved} onRemoved={onRemoved} />);
  return { ...view, onSaved, onRemoved, region: () => screen.getByRole("region", { name: "Logo de la empresa" }) };
}
const sheet = () => screen.getByRole("dialog", { name: "Logo de la empresa" });
const fileInput = () => sheet().querySelector<HTMLInputElement>('input[type="file"]')!;
async function pick(file: File) {
  await act(async () => { fireEvent.change(fileInput(), { target: { files: [file] } }); });
}
async function openAndUpload(user = userEvent.setup()) {
  await user.click(screen.getByRole("button", { name: "Subir logo" }));
  await pick(png());
  await waitFor(() => expect(uploads).toHaveLength(1));
  return user;
}

describe("the compact row", () => {
  it("shows the initials, why the logo is needed and «Subir logo» while there is none", () => {
    const { region } = mount();
    expect(region()).toHaveAttribute("id", "logo");
    expect(within(region()).getByText("Necesario para publicar")).toBeInTheDocument();
    expect(within(region()).getByText("AC")).toBeInTheDocument();
    expect(within(region()).getByText(/Lo necesitas para publicar el sitio/)).toBeInTheDocument();
    expect(within(region()).getByRole("button", { name: "Subir logo" })).toBeEnabled();
    expect(within(region()).queryByRole("button", { name: "Cambiar logo" })).toBeNull();
  });

  it("shows the whole saved logo in the square tile and «Cambiar logo»", () => {
    const { region } = mount({ logo: LOGO });
    const image = within(region()).getByRole("img", { name: "Logo actual de Aldrich Company" });
    expect(image).toHaveAttribute("src", LOGO);
    expect(image).toHaveClass("object-contain");
    // The settings row shows the logo at its natural aspect (fixed height, up to 3:1), not squeezed into a square.
    expect(image.closest("[data-company-logo-tile]")).toHaveAttribute("data-shape", "auto");
    expect(within(region()).getByText("Listo para publicar")).toBeInTheDocument();
    expect(within(region()).getByRole("button", { name: "Cambiar logo" })).toBeInTheDocument();
  });

  it("is read-only for everyone but the owner, pointing to the account owner", async () => {
    const user = userEvent.setup();
    const { region } = mount({ logo: LOGO, readOnly: true });
    expect(within(region()).getByText("Solo lectura")).toBeInTheDocument();
    expect(within(region()).getByText(/Solo la persona dueña de la cuenta puede cambiarlo/)).toBeInTheDocument();
    expect(within(region()).queryByRole("button", { name: /Subir logo|Cambiar logo/ })).toBeNull();
    await user.click(within(region()).getByRole("button", { name: "Ver vista previa" }));
    const previews = within(sheet()).getByRole("region", { name: "Así lo ven los candidatos" });
    // Header previews follow the careers header (natural aspect); vacancy cards keep the square avatar.
    for (const theme of ["claro", "oscuro"]) {
      expect(within(previews).getByRole("img", { name: new RegExp(`^Encabezado de tu sitio.*fondo ${theme}$`) }).querySelector("[data-company-logo-tile]")).toHaveAttribute("data-shape", "auto");
      expect(within(previews).getByRole("img", { name: `Tarjeta de vacante con tu logo, en fondo ${theme}` }).querySelector("[data-company-logo-tile]")).toHaveAttribute("data-shape", "square");
    }
    expect(within(sheet()).getByText(/pídeselo a la persona dueña de la cuenta/)).toBeInTheDocument();
    expect(within(sheet()).queryByRole("button", { name: /Guardar logo|Quitar|Elegir/ })).toBeNull();
    expect(fileInput()).toBeNull();
  });

  it("read-only without a logo: no actions at all, and a dropped file does nothing", () => {
    const { region } = mount({ readOnly: true });
    expect(within(region()).queryByRole("button")).toBeNull();
    fireEvent.drop(region().querySelector("[data-logo-row]")!, { dataTransfer: { files: [png()], types: ["Files"] } });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(uploadLogo).not.toHaveBeenCalled();
  });
});

describe("step 1 · pick", () => {
  it("opens the sheet with the requirements, closes with Escape and returns focus to the opener", async () => {
    const user = userEvent.setup();
    mount();
    const opener = screen.getByRole("button", { name: "Subir logo" });
    await user.click(opener);
    expect(within(sheet()).getByRole("listitem", { current: "step" })).toHaveTextContent("Elegir archivo");
    const requirements = within(sheet()).getByRole("list", { name: "Requisitos del logo" });
    expect(requirements).toHaveTextContent("PNG o WebP");
    expect(requirements).toHaveTextContent("Hasta 5 MB");
    expect(requirements).toHaveTextContent("Mínimo 64 px por lado; se ve mejor desde 256 px");
    expect(requirements).toHaveTextContent("Fondo transparente, recomendado");
    expect(fileInput()).toHaveAttribute("accept", "image/png,image/webp");
    expect(within(sheet()).getByRole("button", { name: "Elegir archivo" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it.each([
    ["type", png("logo-aldrich.jpg", 1024, "image/jpeg"), "«logo-aldrich.jpg» es JPG."],
    ["big", png("logo.png", 7.8 * 1024 * 1024), "La imagen pesa 7.8 MB."],
    ["small", png("logo.png"), "La imagen mide 48 × 48 px."],
  ] as const)("refuses a %s file before uploading, says why and marks the requirement", async (key, file, title) => {
    if (key === "small") vi.mocked(readLogoImage).mockResolvedValue({ naturalWidth: 48, naturalHeight: 48 } as HTMLImageElement);
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Subir logo" }));
    await pick(file);
    expect(await within(sheet()).findByRole("alert")).toHaveTextContent(title);
    expect(sheet().querySelector(`[data-requirement="${key}"]`)).toHaveAttribute("data-invalid", "true");
    expect(within(sheet()).getByRole("button", { name: "Elegir otro archivo" })).toBeInTheDocument();
    expect(uploadLogo).not.toHaveBeenCalled();
  });

  it("takes a pasted image (Ctrl + V) and a file dropped on the sheet", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Subir logo" }));
    const pasted = png("pegado.png");
    const paste = createEvent.paste(sheet(), {});
    Object.defineProperty(paste, "clipboardData", { value: { files: [pasted], items: [] } });
    await act(async () => { fireEvent(sheet(), paste); });
    await waitFor(() => expect(uploads.map(upload => upload.file.name)).toEqual(["pegado.png"]));
    await act(async () => uploads[0].done({ kind: "cancelled" }));
  });

  it("opens straight into the upload when a file is dropped on the row", async () => {
    const { region } = mount();
    const row = region().querySelector("[data-logo-row]")!;
    fireEvent.dragOver(row, { dataTransfer: { types: ["Files"] } });
    expect(row).toHaveAttribute("data-dragging", "true");
    expect(within(region()).getByText(/Suelta el archivo/)).toBeInTheDocument();
    await act(async () => { fireEvent.drop(row, { dataTransfer: { files: [png("soltado.png")], types: ["Files"] } }); });
    await waitFor(() => expect(uploads.map(upload => upload.file.name)).toEqual(["soltado.png"]));
    expect(within(sheet()).getByRole("listitem", { current: "step" })).toHaveTextContent("Revisar y guardar");
  });
});

describe("step 2 · upload, review and save", () => {
  it("shows honest progress, keeps «Guardar logo» disabled meanwhile and can cancel the upload", async () => {
    mount();
    const user = await openAndUpload();
    expect(within(sheet()).getByText("Vista previa · aún no se guarda")).toBeInTheDocument();
    act(() => uploads[0].options.onProgress?.(0.62));
    expect(within(sheet()).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "62");
    expect(within(sheet()).getByText("62 %")).toBeInTheDocument();
    expect(within(sheet()).getByRole("button", { name: "Guardar logo" })).toBeDisabled();
    // No transport progress (multipart fallback): indeterminate, not a made-up figure.
    act(() => uploads[0].options.onProgress?.(null));
    expect(within(sheet()).getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
    await user.click(within(sheet()).getByRole("button", { name: "Cancelar subida" }));
    expect(uploads[0].options.signal?.aborted).toBe(true);
    expect(within(sheet()).getByRole("button", { name: "Elegir archivo" })).toBeInTheDocument();
  });

  it("changes nothing until «Guardar logo», then saves once, closes and confirms in the row", async () => {
    const { onSaved, region } = mount();
    const user = await openAndUpload();
    await act(async () => uploads[0].done({ kind: "done", media }));
    expect(within(sheet()).getByText("Subido · falta guardar")).toBeInTheDocument();
    const previews = within(sheet()).getByRole("region", { name: "Así lo ven los candidatos" });
    expect(previews.querySelector('[data-preview-theme="light"]')).toHaveTextContent("Fondo claro");
    expect(previews.querySelector('[data-preview-theme="dark"]')).toHaveTextContent("Fondo oscuro");
    expect(within(previews).getAllByRole("img", { name: /Encabezado de tu sitio de empleo/ })).toHaveLength(2);
    expect(within(previews).getAllByRole("img", { name: /Tarjeta de vacante/ })).toHaveLength(2);
    expect(within(sheet()).getByText(/aldrich-logo\.png/)).toBeInTheDocument();
    expect(within(sheet()).getByText("PNG · 38 KB · 512 × 212 px")).toBeInTheDocument();
    expect(setCompanyLogoAction).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    const pending = deferred<Awaited<ReturnType<typeof setCompanyLogoAction>>>();
    vi.mocked(setCompanyLogoAction).mockReturnValue(pending.promise);
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    expect(setCompanyLogoAction).toHaveBeenCalledExactlyOnceWith(media.id);
    expect(within(sheet()).getByRole("button", { name: "Guardando…" })).toBeDisabled();
    await act(async () => pending.resolve({ kind: "updated", logo: saved }));
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(saved);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Exactly one toast (the standard notify one: title, description and «Cerrar» in Sileo's single pill + body) next to the inline status.
    expect(sileo.success).toHaveBeenCalledTimes(1);
    expect(sileo.success).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Logo actualizado.", description: "El logo de tu empresa quedó guardado.", button: expect.objectContaining({ title: "Cerrar" }) }));
    expect(within(region()).getByRole("status")).toHaveTextContent("Logo guardado. Ya puedes publicar tu sitio de empleo.");
    // In the row's text column, under the title, whatever the tile width (a fixed indent missed a wide logo by 104 px; L16).
    const column = within(region()).getByRole("status").closest("[data-logo-text]");
    expect(column).not.toBeNull();
    expect(column).toHaveTextContent(/^Logo de la empresa/);
    expect(region().querySelector('[class*="pl-20"]')).toBeNull();
    // Below md the tile sits above the text, which then gets the card's full width (a 192 px wordmark beside it left 122 px
    // on a 390 px phone and pushed «Listo para publicar» past the card edge; L17). From md up it stays one row.
    const line = column!.parentElement!;
    expect(line).toHaveClass("max-md:flex-col", "max-md:items-start", "md:flex-row", "md:items-center", "md:flex-nowrap");
    expect(column).toHaveClass("max-md:w-full", "md:flex-1");
    expect(column).not.toHaveClass("flex-1");
    expect(within(region()).getByRole("link", { name: "Ir al sitio de empleo" })).toHaveAttribute("href", "/empresa/sitio");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:logo-preview");
  });

  it("«Descartar» closes without saving anything", async () => {
    const { onSaved } = mount();
    const user = await openAndUpload();
    await act(async () => uploads[0].done({ kind: "done", media }));
    await user.click(within(sheet()).getByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(setCompanyLogoAction).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("keeps the sheet open and explains a failed save without backend text", async () => {
    const { onSaved } = mount();
    const user = await openAndUpload();
    await act(async () => uploads[0].done({ kind: "done", media }));
    vi.mocked(setCompanyLogoAction).mockResolvedValue({ kind: "invalid_media", reference: { status: 400, code: "validation_error" } });
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    expect(sileo.error).toHaveBeenLastCalledWith(expect.objectContaining({ title: "No se guardó el logo" }));
    render(<>{vi.mocked(sileo.error).mock.lastCall![0].description}</>);
    expect(screen.getByText("Sube el logo de nuevo. La imagen no es un logo válido de tu empresa.")).toBeInTheDocument();
    expect(within(sheet()).getByRole("status")).toHaveTextContent("No se guardó · ver aviso");
    expect(within(sheet()).getByRole("button", { name: "Usar este logo" })).toBeEnabled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("says a failed upload saved nothing and retries the same file", async () => {
    mount();
    const user = await openAndUpload();
    await act(async () => uploads[0].done({ kind: "failed", message: "No pudimos confirmar la subida. Revisa tu conexión e inténtalo de nuevo." }));
    const alert = within(sheet()).getByRole("alert");
    expect(alert).toHaveTextContent("No se subió «aldrich-logo.png».");
    expect(alert).toHaveTextContent("No se guardó ningún cambio. Puedes reintentar sin riesgo.");
    await user.click(within(sheet()).getByRole("button", { name: "Reintentar" }));
    expect(uploads).toHaveLength(2);
    expect(uploads[1].file).toBe(uploads[0].file);
  });

  it("crops only when asked: «Recortar» → «Guardar recorte» uploads the cropped file for review; Escape steps back", async () => {
    mount();
    const user = await openAndUpload();
    await act(async () => uploads[0].done({ kind: "done", media }));
    await user.click(within(sheet()).getByRole("button", { name: "Recortar" }));
    expect(within(sheet()).getByText(/Opcional\. Tu logo se muestra completo/)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(within(sheet()).getByText("Subido · falta guardar")).toBeInTheDocument();
    await user.click(within(sheet()).getByRole("button", { name: "Recortar" }));
    vi.mocked(cropImage).mockResolvedValue(new Blob([new Uint8Array(10)], { type: "image/png" }));
    await user.click(within(sheet()).getByRole("button", { name: "Encuadre de prueba" }));
    await user.click(within(sheet()).getByRole("button", { name: "Guardar recorte" }));
    await waitFor(() => expect(uploads).toHaveLength(2));
    // A logo crop uses the 64 px logo minimum, not the 200 px gallery one (an 800 × 200 logo must be croppable).
    expect(vi.mocked(cropImage).mock.lastCall![3]).toBe("logo");
    expect(uploads[1].file.name).toBe("aldrich-logo.png");
    expect(uploads[1].file).not.toBe(uploads[0].file);
    expect(setCompanyLogoAction).not.toHaveBeenCalled();
  });
});

describe("leaving with an unsaved upload", () => {
  it.each(["Escape", "✕ Cerrar"])("%s asks «¿Descartar el logo sin guardar?» instead of discarding silently", async how => {
    const { onSaved } = mount();
    const user = await openAndUpload();
    await act(async () => uploads[0].done({ kind: "done", media }));
    const close = () => how === "Escape" ? user.keyboard("{Escape}") : user.click(within(sheet()).getByRole("button", { name: "Cerrar" }));
    await close();
    const confirm = await screen.findByRole("alertdialog", { name: "¿Descartar el logo sin guardar?" });
    expect(confirm).toHaveTextContent("El logo que subiste no se guardará.");
    await user.click(within(confirm).getByRole("button", { name: "Seguir revisando" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(within(sheet()).getByText("Subido · falta guardar")).toBeInTheDocument();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    await close();
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Descartar logo" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(setCompanyLogoAction).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:logo-preview");
  });

  it("✕ during the optional crop asks too (Escape there only steps back)", async () => {
    mount();
    const user = await openAndUpload();
    await act(async () => uploads[0].done({ kind: "done", media }));
    await user.click(within(sheet()).getByRole("button", { name: "Recortar" }));
    await user.click(within(sheet()).getByRole("button", { name: "Cerrar" }));
    expect(await screen.findByRole("alertdialog", { name: "¿Descartar el logo sin guardar?" })).toBeInTheDocument();
  });

  it("closes without asking when nothing was uploaded", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Subir logo" }));
    await user.click(within(sheet()).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("arriving from the publication checklist (#logo)", () => {
  afterEach(() => { window.history.replaceState(null, "", "/"); });
  beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); window.history.replaceState(null, "", "/empresa/configuracion#logo"); });

  it("opens the sheet on step 1 for an owner without a logo; closing returns focus to «Subir logo»", async () => {
    const user = userEvent.setup();
    mount();
    expect(await screen.findByRole("dialog", { name: "Logo de la empresa" })).toBeInTheDocument();
    expect(within(sheet()).getByRole("listitem", { current: "step" })).toHaveTextContent("Elegir archivo");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: "Subir logo" })).toHaveFocus());
  });

  it.each([["an owner with a logo", { logo: LOGO }], ["a non-owner", { readOnly: true }]] as const)("only focuses and highlights the row for %s", async (_who, props) => {
    const { region } = mount(props);
    await waitFor(() => expect(region()).toHaveFocus());
    expect(region()).toHaveAttribute("data-highlighted", "true");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("changing only the hash to #logo while already on the page (L16)", () => {
  afterEach(() => { window.history.replaceState(null, "", "/"); });
  beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); window.history.replaceState(null, "", "/empresa/configuracion"); });
  const goToLogo = () => act(() => {
    window.history.replaceState(null, "", "/empresa/configuracion#logo");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

  it("opens step 1 for an owner without a logo", async () => {
    mount();
    expect(screen.queryByRole("dialog")).toBeNull();
    goToLogo();
    expect(await screen.findByRole("dialog", { name: "Logo de la empresa" })).toBeInTheDocument();
    expect(within(sheet()).getByRole("listitem", { current: "step" })).toHaveTextContent("Elegir archivo");
  });

  it("focuses and highlights the row when there is a logo, and ignores other hashes", async () => {
    const { region } = mount({ logo: LOGO });
    act(() => {
      window.history.replaceState(null, "", "/empresa/configuracion#equipo");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(region()).not.toHaveAttribute("data-highlighted");
    goToLogo();
    await waitFor(() => expect(region()).toHaveFocus());
    expect(region()).toHaveAttribute("data-highlighted", "true");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("change and remove", () => {
  it("removes after a confirmation that says the published site stays online but cannot be republished", async () => {
    vi.mocked(loadSitePublishedAction).mockResolvedValue(true);
    vi.mocked(removeCompanyLogoAction).mockResolvedValue({ kind: "removed" });
    const user = userEvent.setup();
    const { onRemoved, region } = mount({ logo: LOGO });
    await user.click(screen.getByRole("button", { name: "Cambiar logo" }));
    expect(within(sheet()).getByRole("img", { name: /Tu logo completo/ })).toHaveAttribute("src", LOGO);
    await waitFor(() => expect(loadSitePublishedAction).toHaveBeenCalledTimes(1));
    await user.click(within(sheet()).getByRole("button", { name: "Quitar" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Quitar el logo?" });
    expect(confirm).toHaveTextContent("Los candidatos verán las iniciales «AC» en tu sitio de empleo y en tus vacantes.");
    expect(confirm).toHaveTextContent("Tu sitio seguirá publicado sin logo, pero no podrás volver a publicar cambios hasta que subas uno nuevo.");
    expect(removeCompanyLogoAction).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Quitar logo" }));
    expect(removeCompanyLogoAction).toHaveBeenCalledTimes(1);
    expect(onRemoved).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sileo.success).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Logo quitado." }));
    expect(within(region()).getByRole("status")).toHaveTextContent("Logo quitado.");
  });

  it("an unpublished site only hears it cannot be published; «Conservar logo» keeps it", async () => {
    const user = userEvent.setup();
    mount({ logo: LOGO });
    await user.click(screen.getByRole("button", { name: "Cambiar logo" }));
    await waitFor(() => expect(loadSitePublishedAction).toHaveBeenCalled());
    await user.click(within(sheet()).getByRole("button", { name: "Quitar" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Quitar el logo?" });
    expect(confirm).toHaveTextContent("Sin logo no podrás publicar tu sitio.");
    expect(confirm).not.toHaveTextContent("seguirá publicado");
    await user.click(within(confirm).getByRole("button", { name: "Conservar logo" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(removeCompanyLogoAction).not.toHaveBeenCalled();
    expect(sheet()).toBeInTheDocument();
  });

  it("keeps the logo and explains a failed removal", async () => {
    vi.mocked(removeCompanyLogoAction).mockResolvedValue({ kind: "forbidden", reference: { status: 403, code: "forbidden" } });
    const user = userEvent.setup();
    const { onRemoved } = mount({ logo: LOGO });
    await user.click(screen.getByRole("button", { name: "Cambiar logo" }));
    await user.click(within(sheet()).getByRole("button", { name: "Quitar" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Quitar logo" }));
    await waitFor(() => expect(sileo.error).toHaveBeenLastCalledWith(expect.objectContaining({ title: "No se quitó el logo" })));
    render(<>{vi.mocked(sileo.error).mock.lastCall![0].description}</>);
    expect(screen.getByText("Solo la persona dueña de la cuenta puede cambiar el logo.")).toBeInTheDocument();
    expect(onRemoved).not.toHaveBeenCalled();
  });

  it("replaces the logo from «Cambiar logo» › «Elegir otro»", async () => {
    const user = userEvent.setup();
    mount({ logo: LOGO });
    await user.click(screen.getByRole("button", { name: "Cambiar logo" }));
    expect(within(sheet()).getByRole("button", { name: "Elegir otro archivo" })).toBeInTheDocument();
    await pick(png("nuevo.png"));
    await waitFor(() => expect(uploads.map(upload => upload.file.name)).toEqual(["nuevo.png"]));
  });
});

describe("adjust step", () => {
  const solidFit: LogoFit = { type: "solid-bg", color: "rgb(255, 255, 255)", contentBox: { top: 0.2, right: 0.2, bottom: 0.2, left: 0.2 } };

  async function openAndUploadToReview(user = userEvent.setup()) {
    await user.click(screen.getByRole("button", { name: "Subir logo" }));
    await pick(png());
    await waitFor(() => expect(uploads).toHaveLength(1));
    await act(async () => uploads[0].done({ kind: "done", media }));
    return user;
  }

  const adjusted: UploadedMedia = { ...media, id: "22345678-1234-4123-8123-123456789abc" };
  // Base UI keeps the thumb hidden until it measures the track, which jsdom never lays out: read the native range input directly.
  const range = () => sheet().querySelector<HTMLInputElement>('input[type="range"]')!;
  // jsdom has no layout to drag the thumb: the native range input takes the change, as with the keyboard.
  const moveSlider = () => fireEvent.change(range(), { target: { value: "0.8" } });

  it("shows «Ajusta tu logo», the margin explanation and a «Tamaño» slider when the image has a detectable background", async () => {
    vi.mocked(readLogoFit).mockReturnValue(solidFit);
    mount();
    await openAndUploadToReview();
    expect(within(sheet()).getByText("Ajusta tu logo")).toBeInTheDocument();
    expect(within(sheet()).getByText(/Quitamos el margen sobrante/)).toBeInTheDocument();
    expect(within(sheet()).getByText("Tamaño")).toBeInTheDocument();
    expect(document.getElementById(range().getAttribute("aria-labelledby")!)).toHaveTextContent("Tamaño");
    expect(range()).toHaveAttribute("aria-valuetext", expect.stringMatching(/^100\s?%$/));
    expect(within(sheet()).getByRole("button", { name: "Usar este logo" })).toBeEnabled();
    expect(within(sheet()).getByRole("button", { name: /Elegir otro/ })).toBeInTheDocument();
    expect(within(sheet()).getByRole("button", { name: "Recortar" })).toBeInTheDocument();
  });

  it("hides the slider and margin text when the image is a photo (NO_FIT)", async () => {
    vi.mocked(readLogoFit).mockReturnValue({ type: "passthrough" });
    mount();
    await openAndUploadToReview();
    expect(sheet().querySelector('[data-slot="slider"]')).toBeNull();
    expect(within(sheet()).queryByText(/Quitamos el margen sobrante/)).toBeNull();
    expect(within(sheet()).getByRole("button", { name: "Usar este logo" })).toBeEnabled();
  });

  it("slider untouched saves the already uploaded media with no second upload", async () => {
    vi.mocked(readLogoFit).mockReturnValue(solidFit);
    vi.mocked(setCompanyLogoAction).mockResolvedValue({ kind: "updated", logo: saved });
    const { onSaved } = mount();
    const user = await openAndUploadToReview();
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    expect(setCompanyLogoAction).toHaveBeenCalledExactlyOnceWith(media.id);
    expect(uploads).toHaveLength(1);
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(saved);
  });

  it("slider moved: «Usar este logo» uploads the adjusted file and saves that one", async () => {
    vi.mocked(setCompanyLogoAction).mockResolvedValue({ kind: "updated", logo: saved });
    const { onSaved } = mount();
    const user = await openAndUploadToReview();
    moveSlider();
    expect(uploads).toHaveLength(1); // nothing is uploaded while choosing
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    expect(adjustLogo).toHaveBeenCalledExactlyOnceWith(expect.anything(), solidFit, 0.8, "aldrich-logo.png");
    await waitFor(() => expect(uploads).toHaveLength(2));
    await act(async () => uploads[1].done({ kind: "done", media: adjusted }));
    expect(setCompanyLogoAction).toHaveBeenCalledExactlyOnceWith(adjusted.id);
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(saved);
  });

  it("a failed upload says so and keeps the chosen size for the retry", async () => {
    mount();
    const user = await openAndUploadToReview();
    moveSlider();
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    await waitFor(() => expect(uploads).toHaveLength(2));
    await act(async () => uploads[1].done({ kind: "failed", message: "Error de red." }));
    expect(sileo.error).toHaveBeenCalledOnce();
    expect(setCompanyLogoAction).not.toHaveBeenCalled();
    expect(range()).toHaveValue("0.8");
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    await waitFor(() => expect(uploads).toHaveLength(3));
  });

  it("retrying a failed save does not upload the adjusted file again", async () => {
    vi.mocked(setCompanyLogoAction).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ kind: "updated", logo: saved });
    const { onSaved } = mount();
    const user = await openAndUploadToReview();
    moveSlider();
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    await waitFor(() => expect(uploads).toHaveLength(2));
    await act(async () => uploads[1].done({ kind: "done", media: adjusted }));
    expect(onSaved).not.toHaveBeenCalled();
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(uploads).toHaveLength(2);
    expect(setCompanyLogoAction).toHaveBeenLastCalledWith(adjusted.id);
  });

  it("a logo adjusted before starts at the size it was saved with", async () => {
    vi.mocked(readLogoImage).mockResolvedValue({ naturalWidth: 1021, naturalHeight: 1021 } as HTMLImageElement);
    mount(); // 60 % of the side: size 0.8
    await openAndUploadToReview();
    expect(range()).toHaveValue("0.8");
  });

  it("choosing another file resets the slider to the new image's starting value", async () => {
    vi.mocked(readLogoFit).mockReturnValue(solidFit);
    mount();
    const user = await openAndUploadToReview();
    moveSlider();
    // Pick another file
    await pick(png("nuevo.png"));
    await waitFor(() => expect(uploads).toHaveLength(2));
    await act(async () => uploads[1].done({ kind: "done", media }));
    // Slider should be at starting value → «Usar este logo» saves without baking
    vi.mocked(setCompanyLogoAction).mockResolvedValue({ kind: "updated", logo: saved });
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    expect(adjustLogo).not.toHaveBeenCalled();
    expect(setCompanyLogoAction).toHaveBeenCalledExactlyOnceWith(media.id);
  });

  it("cropping resets the slider to the new image's starting value", async () => {
    vi.mocked(readLogoFit).mockReturnValue(solidFit);
    vi.mocked(cropImage).mockResolvedValue(new Blob([new Uint8Array(10)], { type: "image/png" }));
    mount();
    const user = await openAndUploadToReview();
    moveSlider();
    // Crop
    await user.click(within(sheet()).getByRole("button", { name: "Recortar" }));
    await user.click(within(sheet()).getByRole("button", { name: "Encuadre de prueba" }));
    await user.click(within(sheet()).getByRole("button", { name: "Guardar recorte" }));
    await waitFor(() => expect(uploads).toHaveLength(2));
    await act(async () => uploads[1].done({ kind: "done", media }));
    // Slider should be reset → save without baking
    vi.mocked(setCompanyLogoAction).mockResolvedValue({ kind: "updated", logo: saved });
    await user.click(within(sheet()).getByRole("button", { name: "Usar este logo" }));
    expect(adjustLogo).not.toHaveBeenCalled();
  });
});
