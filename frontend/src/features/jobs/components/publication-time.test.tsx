import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { listItem, vacancyDetail } from "../api/public-fixtures";
import { PublicVacancyCard } from "./PublicVacancyCard";
import { formatRelativePublishedDate } from "../formatters";

const NOW = new Date("2026-10-18T12:00:00Z");
afterEach(() => { cleanup(); vi.useRealTimers(); });
it.each([
  ["2026-10-18T11:59:45Z", "Hace unos instantes"],
  ["2026-10-18T11:58:00Z", "Hace 2 min"],
  ["2026-10-18T10:00:00Z", "Hace 2 h"],
  ["2026-10-17T10:00:00Z", "Ayer"],
  ["2026-10-15T10:00:00Z", "Hace 3 días"],
  ["2026-10-01T10:00:00Z", "1 de octubre de 2026"],
  ["2026-10-18T14:00:00Z", "18 de octubre de 2026"],
])("formats the real publication %s as %s", (published_at, label) => {
  // The compact card (T6) shows this label once mounted; the server HTML carries the absolute date.
  expect(formatRelativePublishedDate(published_at, NOW.getTime())).toBe(label);
});
it.each([
  // 20:00 on the 15th and 08:00 on the 18th in Mexico City: three days, although UTC counts two.
  ["2026-10-16T02:00:00Z", "2026-10-18T14:00:00Z", "Hace 3 días"],
  // 07:00 on the 17th seen at 19:00 on the 18th: yesterday, although UTC is already on the 19th.
  ["2026-10-17T13:00:00Z", "2026-10-19T01:00:00Z", "Ayer"],
])("counts Mexico City days from %s to %s", (published_at, now, label) => {
  expect(formatRelativePublishedDate(published_at, Date.parse(now))).toBe(label);
});
it("refreshes time and expires Nueva while the list remains open", async () => {
  vi.useFakeTimers(); vi.setSystemTime(NOW);
  render(<PublicVacancyCard job={{ ...listItem(vacancyDetail), published_at: "2026-10-16T12:01:00Z" }} />);
  expect(screen.getByText("Nueva")).toBeVisible();
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(screen.queryByText("Nueva")).toBeNull();
});
