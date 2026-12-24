import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { buttonVariants as dashboardButtonVariants } from "@/components/company-dashboard/ui/button";
import { badgeVariants } from "./badge";
import { Button, buttonVariants } from "./button";

afterEach(cleanup);

it("paints the link variant with the readable violet text token (dark --primary is a ~2:1 fill, not text)", () => {
  render(<Button variant="link">Conoce la empresa</Button>);
  const link = screen.getByRole("button", { name: "Conoce la empresa" });
  expect(link).toHaveClass("text-primary-text", "underline-offset-4", "hover:underline");
  expect(link).not.toHaveClass("text-primary");
});

it("keeps the default variant on the primary fill with its own foreground", () => {
  render(<Button>Guardar</Button>);
  expect(screen.getByRole("button", { name: "Guardar" })).toHaveClass("bg-primary", "text-primary-foreground");
});

// White text on --primary is 5.31:1. A translucent hover fill lightened it to 3.89:1 on a white card; darkening keeps it above.
it("darkens the primary fill on hover, so its white text keeps its contrast", () => {
  const DARKER = "hover:bg-[color-mix(in_oklab,var(--primary),black_12%)]";
  for (const variants of [buttonVariants, dashboardButtonVariants]) expect(variants().split(" ")).toContain(DARKER);
  expect(badgeVariants().split(" ")).toContain(`[a]:${DARKER}`);
  for (const variants of [buttonVariants, dashboardButtonVariants, badgeVariants]) expect(variants()).not.toContain("bg-primary/80");
});
