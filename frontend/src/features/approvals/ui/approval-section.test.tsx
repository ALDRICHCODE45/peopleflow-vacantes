import { act, cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApprovalSection } from "./approval-section";

const settings = vi.hoisted(() => vi.fn());
vi.mock("@/features/process-templates/actions", () => ({ loadVacancySettingsAction: settings }));
vi.mock("./answerer-card", () => ({ AnswererCard: ({ readOnly }: { readOnly: boolean }) => <div data-testid="answerer" data-readonly={readOnly} /> }));
beforeEach(() => settings.mockReset()); afterEach(cleanup);
const show = async (result: unknown) => { settings.mockResolvedValue(result); render(<ApprovalSection draftId="v1" />); await act(async () => {}); };

it("shows who gives it when some column asks for one, also when that could not be known", async () => {
  await show({ ok: true, data: { automations: [{ kind: "advance", enabled: true }, { kind: "approval", enabled: true }] } }); expect(screen.getByTestId("answerer")).toBeInTheDocument(); cleanup();
  await show({ ok: false, code: "uncertain", reference: {} }); expect(screen.getByTestId("answerer")).toBeInTheDocument();
});
it("without any says so, and where it is added", async () => {
  await show({ ok: true, data: { automations: [{ kind: "approval", enabled: false }] } });
  expect(screen.queryByTestId("answerer")).toBeNull(); expect(screen.getByText(/Ninguna columna lo pide en esta vacante/)).toBeVisible(); expect(screen.getByRole("link", { name: "Proceso" })).toHaveAttribute("href", "/empresa/vacantes/v1/configuracion/proceso");
});
