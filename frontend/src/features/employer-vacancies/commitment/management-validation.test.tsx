import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { saveDraftManagementAction } from "@/features/jobs/drafts/pipeline/management-actions";
import { CommitmentPage } from "./commitment-page";
import { managementFixture } from "../management-config/test-fixture";
import { deliveryFixture } from "../delivery-config/test-fixture";
import { pipelineFixture } from "../stage-config/test-fixture";
vi.mock("@/features/jobs/drafts/pipeline/management-actions", () => ({ loadDraftManagementAction: vi.fn(), saveDraftManagementAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/pipeline/delivery-actions", () => ({ loadDraftDeliveryAction: vi.fn(), saveDraftDeliveryAction: vi.fn(), previewDraftDeliveryAction: vi.fn(), loadDeliveryStatusAction: vi.fn(), renegotiateDraftCommitmentAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/ui/draft-leave-guard", () => ({ DraftLeaveGuard: () => null }));
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
vi.mock("../management-config/date-field", async importOriginal => {
  const original = await importOriginal<typeof import("../management-config/date-field")>();
  const { ManagementDateField } = original;
  return { ...original, ManagementDateField: (props: React.ComponentProps<typeof ManagementDateField>) => <>
    <ManagementDateField {...props} />
    {/* Exercise the parent's validation boundary even if the picker emits a bad date. */}
    <button onClick={() => props.onChange("2026-10-17")}>Emitir fecha futura</button>
  </> };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it("rejects a changed future date and another invalid field, and takes to the first one that is read", () => {
  render(<CommitmentPage delivery={deliveryFixture()} deliveryEtag='"d-0"' stages={pipelineFixture().stages} draftId="123e4567-e89b-42d3-a456-426614174000" management={managementFixture()} managementEtag='"management"' />);
  fireEvent.change(screen.getByRole("textbox", { name: "Plazas a cubrir" }), { target: { value: "abc" } });
  fireEvent.click(screen.getByRole("button", { name: "Emitir fecha futura" }));
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  expect(saveDraftManagementAction).not.toHaveBeenCalled();
  expect(screen.getByRole("textbox", { name: "Plazas a cubrir" })).toHaveFocus();
  expect(screen.getByText("Elige hoy o una fecha pasada.")).toHaveAttribute("data-slot", "field-error");
  expect(screen.getByText("Escribe un número entero.")).toHaveAttribute("data-slot", "field-error");
});
