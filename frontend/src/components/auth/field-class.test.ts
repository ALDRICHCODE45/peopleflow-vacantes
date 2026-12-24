import { expect, it } from "vitest";
import { FIELD_CLASS } from "./field-class";

// iOS zooms the page into any field under 16 px when it takes focus.
it("keeps the fields at 16 px on a phone, and at the design's 15 px from md", () => {
  const sizes = FIELD_CLASS.split(" ").filter(name => /^(md:)?text-(base|sm|xs|\[\d+px\])$/.test(name));
  expect(sizes).toEqual(["text-base", "md:text-[15px]"]);
});
