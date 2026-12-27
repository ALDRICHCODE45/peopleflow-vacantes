// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { NextInterview } from "@/features/inbox/model";
import { SoonNotice } from "./soon-notice";

const next = (over: Partial<NextInterview> = {}): NextInterview => ({ id: "00000000-0000-4000-8000-000000000001", vacancy_id: "00000000-0000-4000-8000-000000000090", candidate_name: "Paola Garza Ruiz", starts_at: "2027-01-07T16:30:00Z", mode: "video", place: "https://meet.example/paola", ...over });
const notice = () => screen.queryByRole("complementary", { name: "Tu próxima entrevista" });
const at = (time: string) => act(async () => { vi.setSystemTime(new Date(time)); await vi.advanceTimersByTimeAsync(10_000); });

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2027-01-07T16:16:00Z")); window.sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("appears ten minutes before, stays while people enter and goes on its own", async () => {
  const { rerender } = render(<SoonNotice next={next()} />);
  expect(notice()).toBeNull();
  await at("2027-01-07T16:20:00Z");
  expect(notice()).toHaveTextContent("Tu entrevista es en 10 minutos");
  expect(screen.getByRole("button", { name: "Entrar" })).toHaveAttribute("href", "https://meet.example/paola");
  expect(screen.getByRole("link", { name: "Ver la entrevista de Paola Garza Ruiz" })).toHaveAttribute("href", "/empresa/calendario?dia=2027-01-07&entrevista=00000000-0000-4000-8000-000000000001");
  await at("2027-01-07T16:31:00Z");
  rerender(<SoonNotice next={null} />);
  expect(notice()).toHaveTextContent("Tu entrevista empieza ahora");
  await at("2027-01-07T16:35:00Z");
  expect(notice()).toBeNull();
});

it("goes at once when it was cancelled, and another one takes its place", async () => {
  vi.setSystemTime(new Date("2027-01-07T16:22:00Z"));
  const { rerender } = render(<SoonNotice next={next()} />);
  expect(notice()).toBeInTheDocument();
  rerender(<SoonNotice next={null} />);
  expect(notice()).toBeNull();
  rerender(<SoonNotice next={next({ id: "00000000-0000-4000-8000-000000000002", candidate_name: "Jorge Medina", mode: "in_person", place: "Reforma 10" })} />);
  expect(notice()).toHaveTextContent("Reforma 10");
  expect(screen.queryByRole("button", { name: "Entrar" })).toBeNull();
});

it("does not come back once it is closed, unless its hour changes", () => {
  vi.setSystemTime(new Date("2027-01-07T16:22:00Z"));
  const first = render(<SoonNotice next={next()} />);
  fireEvent.click(screen.getByRole("button", { name: "Cerrar el aviso" }));
  expect(notice()).toBeNull();
  first.unmount();
  const { rerender } = render(<SoonNotice next={next()} />);
  expect(notice()).toBeNull();
  rerender(<SoonNotice next={next({ starts_at: "2027-01-07T16:31:00Z" })} />);
  expect(notice()).toBeInTheDocument();
});

it("says that the link is missing and never opens what is not an address", () => {
  vi.setSystemTime(new Date("2027-01-07T16:22:00Z"));
  const { rerender } = render(<SoonNotice next={next({ place: null })} />);
  expect(notice()).toHaveTextContent("Falta el enlace");
  rerender(<SoonNotice next={next({ place: "javascript:alert(1)" })} />);
  expect(screen.queryByRole("button", { name: "Entrar" })).toBeNull();
});
