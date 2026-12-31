import { act, cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadAnswererAction } from "@/features/approvals/actions";
import { loadDraftDeliveryAction } from "@/features/jobs/drafts/pipeline/delivery-actions";
import { loadAsTemplateAction } from "@/features/process-templates/actions";
import { direct } from "@/features/process-templates/testing";
import { loadTeamAction } from "@/features/vacancy-team/actions";
import { factOfDelivery, factOfTeam, factsOfProcess, useSectionFactsLoader } from "./section-facts";

vi.mock("@/features/approvals/actions", () => ({ loadAnswererAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/pipeline/delivery-actions", () => ({ loadDraftDeliveryAction: vi.fn() }));
vi.mock("@/features/process-templates/actions", () => ({ loadAsTemplateAction: vi.fn() }));
vi.mock("@/features/vacancy-team/actions", () => ({ loadTeamAction: vi.fn() }));
beforeEach(() => vi.resetAllMocks()); afterEach(cleanup);

it("says the process: how many columns, and how many go on alone", () => {
  const base = direct, count = base.columns.length, client = { ...base, columns: base.columns.map((column, i) => i === 1 ? { ...column, purpose: "client_approval" as const } : { ...column, purpose: undefined, advance: undefined, approval: undefined }) };
  expect(factsOfProcess({ ...client, client: { ...base.client, auto_advance: false } } as never).proceso).toBe(`${count} columnas`);
  expect(factsOfProcess({ ...client, client: { ...base.client, auto_advance: true } } as never).proceso).toBe(`${count} columnas, 1 avanza sola`);
  expect(factsOfProcess(null)).toEqual({});
});
it("says the delivery without making up what is not there", () => {
  expect(factOfDelivery({ targetQuantity: 2, commitmentDate: "2027-01-08" })).toBe("2 candidatos para el 8 ene"); expect(factOfDelivery({ targetQuantity: 1, commitmentDate: "2027-01-08" })).toBe("1 candidato para el 8 ene");
  expect(factOfDelivery({ targetQuantity: null, commitmentDate: "2027-01-08" })).toBe("Para el 8 ene"); expect(factOfDelivery({ targetQuantity: 2, commitmentDate: null })).toBe("Todavía sin fecha");
});
it("says who carries it and who decides, by their first name", () => {
  const members = [{ function: "collaborator", user: { name: "Ana Paz" } }, { function: "responsible", user: { name: "Rafa Reclutador" } }];
  expect(factOfTeam({ mode: "with_responsible", members }, "Olga Dueña")).toBe("Rafa la lleva, Olga decide"); expect(factOfTeam({ mode: "with_responsible", members })).toBe("Rafa la lleva");
  expect(factOfTeam({ mode: "shared", members: [] }, "Olga Dueña")).toBe("La llevan entre todos, Olga decide"); expect(factOfTeam({ mode: "with_responsible", members: [] })).toBeUndefined();
});
function Probe({ enabled = true, section = "proceso" }: { enabled?: boolean; section?: string }) { const { facts, refresh } = useSectionFactsLoader("v1", enabled, section); return <button onClick={refresh}>{JSON.stringify(facts)}</button>; }
it("one that fails says nothing and leaves the others; it reads nothing before the vacancy opens, and again after saving or changing section", async () => {
  vi.mocked(loadAsTemplateAction).mockRejectedValue(new Error("offline")); vi.mocked(loadAnswererAction).mockRejectedValue(new Error("offline")); vi.mocked(loadTeamAction).mockResolvedValue({ ok: false } as never);
  vi.mocked(loadDraftDeliveryAction).mockResolvedValue({ ok: true, delivery: { targetQuantity: 2, commitmentDate: "2027-01-08" }, etag: "" } as never);
  const { rerender } = render(<Probe enabled={false} />); await act(async () => {}); expect(loadDraftDeliveryAction).not.toHaveBeenCalled();
  rerender(<Probe />); expect(await screen.findByText('{"entrega":"2 candidatos para el 8 ene"}')).toBeVisible();
  await act(async () => screen.getByRole("button").click()); expect(loadDraftDeliveryAction).toHaveBeenCalledTimes(2); await act(async () => rerender(<Probe section="entrega" />)); expect(loadDraftDeliveryAction).toHaveBeenCalledTimes(3);
});
