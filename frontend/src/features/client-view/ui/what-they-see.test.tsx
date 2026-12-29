// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Portal } from "@/features/process-templates/model";
import { WhatTheySee } from "./what-they-see";

const portal = (over: Partial<Portal> = {}): Portal => ({ progress: false, people: false, agreements: true, documents: true, times: false, ...over });
beforeEach(() => { vi.stubGlobal("PointerEvent", MouseEvent); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("turning on «Personas sin sus datos» also turns on «Cómo va»", async () => {
  const onChange = vi.fn();
  render(<WhatTheySee value={portal()} readOnly={false} onChange={onChange} />);
  await userEvent.click(screen.getByRole("switch", { name: "Personas sin sus datos" }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ progress: true, people: true }));
});

it("turning off «Cómo va» also turns off «Personas sin sus datos»", async () => {
  const onChange = vi.fn();
  render(<WhatTheySee value={portal({ progress: true, people: true })} readOnly={false} onChange={onChange} />);
  await userEvent.click(screen.getByRole("switch", { name: "Cómo va" }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ progress: false, people: false }));
});

it("rows with soon show «Muy pronto» without a switch", () => {
  render(<WhatTheySee value={portal()} readOnly={false} onChange={vi.fn()} />);
  expect(screen.getAllByText("Muy pronto")).toHaveLength(2);
  expect(screen.queryByRole("switch", { name: "Lo que acordaron" })).not.toBeInTheDocument();
  expect(screen.queryByRole("switch", { name: "Documentos" })).not.toBeInTheDocument();
  expect(screen.getByRole("switch", { name: "Cómo va" })).toBeInTheDocument();
});

it("soon values are kept as they came when toggling other switches", async () => {
  const onChange = vi.fn();
  render(<WhatTheySee value={portal({ agreements: true, documents: true })} readOnly={false} onChange={onChange} />);
  await userEvent.click(screen.getByRole("switch", { name: "Cómo va" }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ agreements: true, documents: true, progress: true }));
});

it("soon values stay false when originally false", async () => {
  const onChange = vi.fn();
  render(<WhatTheySee value={portal({ agreements: false, documents: false })} readOnly={false} onChange={onChange} />);
  await userEvent.click(screen.getByRole("switch", { name: "Cuánto ha tardado" }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ agreements: false, documents: false, times: true }));
});

it("read only disables all switches", () => {
  render(<WhatTheySee value={portal({ progress: true })} readOnly={true} onChange={vi.fn()} />);
  for (const sw of screen.getAllByRole("switch")) expect(sw).toBeDisabled();
});

it("shows the shield note about names and CV", () => {
  render(<WhatTheySee value={portal()} readOnly={false} onChange={vi.fn()} />);
  expect(screen.getByText("Los nombres y el CV solo aparecen cuando le presentas a alguien. Eso no se puede cambiar.")).toBeVisible();
});
