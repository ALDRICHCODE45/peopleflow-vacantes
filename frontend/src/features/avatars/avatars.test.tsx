import "@testing-library/jest-dom/vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyState } from "@/features/employer-company/actions";
import { chooseAvatarAction, loadFacesAction } from "./actions";
import { MemberFacesProvider, useChooseAvatar } from "./faces";
import { faceName, GROUPS, recipeOf } from "./gallery";
import { BACKGROUNDS, colorOf, facesSchema, pictureOf, type Faces } from "./model";
import { MemberFace } from "./ui/member-face";

vi.mock("./actions", () => ({ loadFacesAction: vi.fn(), chooseAvatarAction: vi.fn(), backToInitialsAction: vi.fn() }));
vi.mock("@/features/identity/identity-session", () => ({ useIdentity: () => ({ result: { ok: true, data: { role: "recruiter", user: { id: "me", full_name: "Rafa Reclutador" } } } }) }));
const membership = vi.hoisted(() => ({ kind: "exists" as string }));
vi.mock("@/features/employer-company/company-membership-context", () => ({ useCompanyMembershipState: () => ({ state: { kind: membership.kind } as CompanyState }) }));

const olga = { user_id: "olga", name: "Olga Dueña", background: "pink", face: "p003", version: null };
const faces: Faces = { mine: { background: "mint", face: null, version: "abc123", recipe: { t: "tM" } }, people: [olga, { user_id: "eva-1", name: null, background: "sand", face: "p009", version: null }] };
const src = (container: HTMLElement) => [...container.querySelectorAll("img")].map(image => image.getAttribute("src"));

afterEach(cleanup);
beforeEach(() => { membership.kind = "exists"; vi.mocked(loadFacesAction).mockReset().mockResolvedValue({ ok: true, data: faces }); vi.mocked(chooseAvatarAction).mockReset(); });

describe("gallery", () => {
  it("has a file for each face, a face for each file, and a name for each", () => {
    const all = GROUPS[0].faces, folder = join(process.cwd(), "public/avatares/caras");
    expect(all).toHaveLength(168);
    expect(new Set(all).size).toBe(168);
    expect(readdirSync(folder).sort()).toEqual(all.map(face => `${face}.webp`).sort());
    expect(all.map(faceName).every(name => /^(Persona|Dibujito) [1-9]\d*$|^[A-ZÁÉÍÓÚ][a-záéíóúñü]+$/.test(name))).toBe(true);
    expect(new Set(all.map(faceName)).size).toBe(168);
  });
  it("only the people can be changed by pieces", () => {
    expect(GROUPS[1].faces.every(face => recipeOf(face) !== null)).toBe(true);
    expect([...GROUPS[2].faces, ...GROUPS[3].faces, null, "constructor"].every(face => recipeOf(face) === null)).toBe(true);
  });
});

describe("where a picture is", () => {
  it("is a file of ours or the one they made, and never what the API should not have said", () => {
    expect(pictureOf(olga, "olga")).toBe("/avatares/caras/p003.webp");
    expect(existsSync(join(process.cwd(), "public", pictureOf(olga, "olga")!))).toBe(true);
    expect(pictureOf(faces.mine!, "me")).toBe("/api/company/avatars/me?v=abc123");
    expect(pictureOf({ background: "pink", face: "../../logo", version: null }, "olga")).toBeNull();
    expect(pictureOf({ background: "pink", face: null, version: null }, "olga")).toBeNull();
  });
  it("shows a colour it does not know as the first one", () => { expect(colorOf("turquoise")).toBe(BACKGROUNDS[0].color); });
  it("reads an answer with something new in it", () => { expect(facesSchema.parse({ ...faces, more: 1, people: [{ ...olga, more: 1 }] }).people).toEqual([olga]); });
});

describe("the face of somebody", () => {
  const show = (node: React.ReactNode) => render(<MemberFacesProvider>{node}</MemberFacesProvider>);
  it("is found by the id, and by the name where the page knows nothing else", async () => {
    const { container } = show(<><MemberFace id="olga" name="Olga D." /><MemberFace name="Olga Dueña" /><MemberFace id="me" name="Rafa Reclutador" /><MemberFace id="eva-1" name="Eva Ruiz" /></>);
    await waitFor(() => expect(src(container)).toEqual(["/avatares/caras/p003.webp", "/avatares/caras/p003.webp", "/api/company/avatars/me?v=abc123", "/avatares/caras/p009.webp"]));
  });
  it("is the initials for whoever chose none, has a namesake, or is not of the team", async () => {
    const { container } = show(<><MemberFace id="olga" name="Olga Dueña" /><MemberFace id="iván" name="iván cárdenas" /><MemberFace name="Eva Ruiz" /><MemberFace id="" name="Olga Dueña" /><MemberFace id="other" name="Olga Dueña" /></>);
    await waitFor(() => expect(src(container)).toHaveLength(1));
    expect(container).toHaveTextContent("ICERODOD");
  });
  it("goes back to the initials when the picture cannot be read", async () => {
    const { container } = show(<MemberFace id="olga" name="Olga Dueña" />);
    await waitFor(() => expect(src(container)).toHaveLength(1));
    fireEvent.error(container.querySelector("img")!);
    expect(src(container)).toHaveLength(0);
    expect(container).toHaveTextContent("OD");
  });
  it("is the initials while they load, if the read fails, and outside a company", async () => {
    vi.mocked(loadFacesAction).mockRejectedValue(new Error("offline"));
    const { container, unmount } = show(<MemberFace id="olga" name="Olga Dueña" />);
    await waitFor(() => expect(loadFacesAction).toHaveBeenCalled());
    expect(container).toHaveTextContent("OD");
    unmount();
    membership.kind = "none"; vi.mocked(loadFacesAction).mockClear();
    const Door = () => <p>{useChooseAvatar() ? "puede" : "no puede"}</p>;
    show(<Door />);
    expect(screen.getByText("no puede")).toBeInTheDocument();
    expect(loadFacesAction).not.toHaveBeenCalled();
  });
});
