import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ProfileSkeleton } from "./skeleton";

it("renders every placeholder without React warnings", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  render(<ProfileSkeleton />);
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
});
