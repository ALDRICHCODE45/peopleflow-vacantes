import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { CandidateSheet } from "./candidate-sheet";
import { loadParticipationAction } from "./actions";
import { boardFixture, detailFixture, historyFixture, vacancyId } from "./board-fixture";
vi.mock("./actions", () => ({ loadParticipationAction: vi.fn(async () => ({ ok: true, data: detailFixture() })), loadHistoryAction: vi.fn(async () => ({ ok: true, data: historyFixture() })) }));
afterEach(cleanup);
it("prioritizes moving forward over the destructive alternative", async () => {
  const board = boardFixture();
  const move = vi.fn();
  const disposition = vi.fn();
  render(<CandidateSheet vacancyId={vacancyId} item={board.participations[0]} board={board} onClose={vi.fn()} onMove={move} onDisposition={disposition} />);
  const sheet = await screen.findByRole("dialog", { name: "Ana Pérez" });
  const moveButton = within(sheet).getByRole("button", { name: "Mover a…" });
  expect(moveButton).toHaveClass("bg-primary");
  // Rule 13.3: what the panel is for lives at its foot, the main action last.
  const foot = moveButton.closest('[data-slot="sheet-footer"]') as HTMLElement;
  expect(within(foot).getAllByRole("button").map(button => button.textContent)).toEqual(["Descartar", "Mover a…"]);
  const discard = within(sheet).getByRole("button", { name: "Descartar" });
  expect(discard).not.toHaveClass("bg-primary");
  // `--destructive` is ~4.1:1 on the card; the status tone (oklch .45 light) clears 4.5:1 (audit B-F14).
  expect(discard).toHaveClass("text-status-danger");
  expect(discard).not.toHaveClass("text-destructive");
  fireEvent.click(discard);
  expect(disposition).toHaveBeenCalledWith(board.participations[0].id, "discard");
  expect(move).not.toHaveBeenCalled();
});
it("has one close, every section in sight, real vacancy footer and newest-first activity", async () => {
  const board = boardFixture();
  render(<CandidateSheet vacancyId={vacancyId} vacancyTitle="Software Developer" item={board.participations[0]} board={board} onClose={vi.fn()} />);
  const sheet = await screen.findByRole("dialog", { name: "Ana Pérez" });
  expect(within(sheet).getAllByRole("button", { name: /Cerrar/ })).toHaveLength(1);
  expect(within(sheet).getByRole("button", { name: "Cerrar ficha" })).toBeVisible();
  expect(await within(sheet).findByRole("tab", { name: "Respuestas" })).toBeVisible();
  // Nothing scrolls sideways: a few sections share one row, and from five on a phone has rows of three.
  expect(within(sheet).getByRole("tablist", { name: "Secciones de la ficha" }).parentElement!.className).not.toContain("overflow-x");
  expect(within(sheet).getAllByRole("tab").map(tab => tab.textContent)).toEqual(["Resumen", "Respuestas", "Historial"]);
  expect(within(sheet).getByText("Software Developer")).toBeVisible();
  expect(sheet).not.toHaveTextContent("Postulación #");
  expect(within(sheet).getByRole("link", { name: "Descargar CV" })).toHaveAttribute("download");
  await act(async () => { fireEvent.click(within(sheet).getByRole("tab", { name: "Historial" })); });
  expect(within(sheet).getAllByRole("listitem")[0]).toHaveTextContent("Contratación → Revisión");
});
it("shows honest empty discard notes rather than omitting their private/public meaning", async () => {
  const board = boardFixture();
  board.participations[0].stage_id = "exit";
  board.participations[0].discard = { reason: { group: "recruiter", key: "profile_mismatch" }, previous_stage_id: "new", recovery_stage_id: "new", discarded_at: "2026-10-18T12:00:00Z" };
  vi.mocked(loadParticipationAction).mockResolvedValueOnce({ ok: true, data: { ...detailFixture(), ...board.participations[0] } });
  render(<CandidateSheet vacancyId={vacancyId} vacancyTitle="Software Developer" item={board.participations[0]} board={board} onClose={vi.fn()} />);
  expect(await screen.findByText("Sin comentario interno")).toBeVisible();
  expect(screen.getByText("Sin mensaje")).toBeVisible();
  expect(screen.getByText(/El candidato ve este mensaje con el estado Finalizada/)).toBeVisible();
});
