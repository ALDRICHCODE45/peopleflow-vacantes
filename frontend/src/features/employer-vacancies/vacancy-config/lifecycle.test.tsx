import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ConfigLifecycleProvider, ConfigReadOnlyNotice } from "./lifecycle";
import { SectionContent } from "./section-content";
import { CommitmentPage } from "../commitment/commitment-page";
import { pipelineFixture } from "../stage-config/test-fixture";
import { deliveryFixture } from "../delivery-config/test-fixture";
import { managementFixture } from "../management-config/test-fixture";
import { activeLifecycle, finishedLifecycle } from "@/features/jobs/drafts/lifecycle-fixture";
import { saveDraftDeliveryAction, previewDraftDeliveryAction } from "@/features/jobs/drafts/pipeline/delivery-actions";
import { saveDraftManagementAction } from "@/features/jobs/drafts/pipeline/management-actions";
vi.mock("@/components/feedback/notify", () => ({ notifyActionResult: vi.fn() }));
vi.mock("@/features/jobs/drafts/pipeline/delivery-actions", () => ({ loadDraftDeliveryAction: vi.fn(), saveDraftDeliveryAction: vi.fn(), previewDraftDeliveryAction: vi.fn(), loadDeliveryStatusAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/pipeline/management-actions", () => ({ loadDraftManagementAction: vi.fn(), saveDraftManagementAction: vi.fn() }));
vi.mock("@/features/jobs/drafts/ui/draft-leave-guard", () => ({ DraftLeaveGuard: () => null }));
vi.mock("./section-facts", () => ({ useRefreshFacts: () => () => {}, useFactsOf: () => {} }));
const message = "El proceso de esta vacante finalizó. La configuración está en solo lectura.";
const failure = { ok: false, reason: "process_finished", lifecycle: finishedLifecycle, reference: { status: 409, code: "process_finished" } } as const;
const commitment = { draftId: "test", delivery: deliveryFixture(), deliveryEtag: '"d"', stages: pipelineFixture().stages, management: managementFixture(), managementEtag: '"m"' };
const mount = (lifecycle = activeLifecycle) => render(<CommitmentPage {...commitment} lifecycle={lifecycle} />);
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveDraftDeliveryAction).mockResolvedValue(failure);
  vi.mocked(previewDraftDeliveryAction).mockResolvedValue({ ok: false, reason: "vacancy_not_published", reference: {} });
  vi.mocked(saveDraftManagementAction).mockResolvedValue(failure);
});
afterEach(cleanup);
it("a section is only read when its vacancy finished, and there is nothing to save", () => {
  mount(finishedLifecycle);
  expect(screen.getAllByText(message)).toHaveLength(1);
  for (const input of screen.getAllByRole("textbox")) expect(input).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
});
it.each(["paused", "closed"] as const)("it can still be changed when %s and active", publication => {
  mount({ ...activeLifecycle, publication });
  expect(screen.queryByText(message)).not.toBeInTheDocument();
  expect(screen.getAllByRole("textbox")[0]).toBeEnabled();
});
it.each([["Objetivo de entrega", saveDraftDeliveryAction], ["Plazas a cubrir", saveDraftManagementAction]] as const)("%s stops being editable when the server says that it finished", async (name, action) => {
  mount();
  const input = screen.getByRole("textbox", { name });
  fireEvent.change(input, { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(screen.getByText(message)).toBeVisible());
  expect(input).toBeDisabled();
  expect(action).toHaveBeenCalledTimes(1);
});
it("a newer lifecycle is shared with the next section without another request, and said once for all its parts", () => {
  const Part = () => <><ConfigReadOnlyNotice /><ConfigReadOnlyNotice /></>;
  const { rerender } = render(<ConfigLifecycleProvider lifecycle={activeLifecycle}><CommitmentPage {...commitment} lifecycle={finishedLifecycle} /></ConfigLifecycleProvider>);
  expect(screen.getByText(message)).toBeVisible();
  rerender(<ConfigLifecycleProvider lifecycle={activeLifecycle}><SectionContent><Part /></SectionContent></ConfigLifecycleProvider>);
  expect(screen.getAllByText(message)).toHaveLength(1);
});
it("the notice can come while the section is open, as when the vacancy ends in another tab", () => {
  const Section = () => <SectionContent><ConfigReadOnlyNotice /></SectionContent>;
  const { rerender } = render(<ConfigLifecycleProvider lifecycle={activeLifecycle}><Section /></ConfigLifecycleProvider>);
  rerender(<ConfigLifecycleProvider lifecycle={finishedLifecycle}><Section /></ConfigLifecycleProvider>);
  expect(screen.getAllByText(message)).toHaveLength(1);
});
it("delivery also stops before PUT on a process-finished preview", async () => {
  vi.mocked(previewDraftDeliveryAction).mockResolvedValue(failure);
  mount();
  fireEvent.change(screen.getByRole("textbox", { name: "Objetivo de entrega" }), { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await screen.findByText(message);
  expect(saveDraftDeliveryAction).not.toHaveBeenCalled();
  expect(screen.getByRole("combobox", { name: "Columna de corte" })).toBeDisabled();
  // Published vacancy (vacancy team T6): the date is read-only and changes only by renegotiation, which a
  // finished process also locks.
  expect(screen.queryByRole("button", { name: "Fecha compromiso" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Renegociar fecha" })).toBeDisabled();
});
