import { afterEach, describe, expect, it, vi } from "vitest";
import { ADJUSTED_SIDE, readLogoSize, type ContentBox } from "@/components/brand/company-logo-fit";
import { adjustFrame, adjustLogo } from "./adjust-logo";

describe("adjustFrame", () => {
  /** Where the logo ends up in the adjusted file. */
  function contentIn(frame: ReturnType<typeof adjustFrame>, box: ContentBox): ContentBox {
    return {
      left: (frame.x + box.left * frame.imageWidth) / frame.width,
      top: (frame.y + box.top * frame.imageHeight) / frame.height,
      right: 1 - (frame.x + (1 - box.right) * frame.imageWidth) / frame.width,
      bottom: 1 - (frame.y + (1 - box.bottom) * frame.imageHeight) / frame.height,
    };
  }
  const shapes: [string, ContentBox, number, number][] = [
    ["a square logo off centre", { top: 0.1, right: 0.3, bottom: 0.4, left: 0.2 }, 400, 400],
    ["a 4:1 wordmark", { top: 0.1, right: 0.025, bottom: 0.1, left: 0.025 }, 800, 200],
    ["a tall logo", { top: 0.05, right: 0.3, bottom: 0.05, left: 0.3 }, 200, 800],
  ];
  it.each(shapes.flatMap(shape => [0.5, 1, 1.2].map(size => [...shape, size] as const)))("%s keeps the chosen size readable (%#)", (_label, box, width, height, size) => {
    const frame = adjustFrame(box, width, height, size);
    expect(Math.max(frame.width, frame.height)).toBe(ADJUSTED_SIDE);
    expect(Math.min(frame.width, frame.height)).toBeGreaterThanOrEqual(64); // the API's minimum
    const content = contentIn(frame, box);
    expect(readLogoSize(content, frame.width, frame.height)).toBeCloseTo(size, 1);
    // Centred and whole.
    expect(content.left).toBeCloseTo(content.right, 2);
    expect(content.top).toBeCloseTo(content.bottom, 2);
    expect(Math.min(content.left, content.top)).toBeGreaterThan(0);
  });
});

describe("adjustLogo", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const box: ContentBox = { top: 0.2, right: 0.2, bottom: 0.2, left: 0.2 };
  const image = { naturalWidth: 400, naturalHeight: 400 } as HTMLImageElement;
  function canvas() {
    const context = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: "" };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done, type) => { done(new Blob(["x"], { type })); });
    return context;
  }

  it("paints the logo's background first and answers a PNG named as one", async () => {
    const context = canvas();
    const file = await adjustLogo(image, { type: "solid-bg", color: "rgb(1, 2, 3)", contentBox: box }, 0.8, "marca.v2.webp");
    expect(file).toMatchObject({ name: "marca.v2.png", type: "image/png" });
    expect(context.fillStyle).toBe("rgb(1, 2, 3)");
    expect(context.fillRect).toHaveBeenCalledBefore(context.drawImage);
  });

  it("keeps a transparent logo transparent", async () => {
    const context = canvas();
    await adjustLogo(image, { type: "transparent-bg", contentBox: box }, 0.8, "marca.png");
    expect(context.fillRect).not.toHaveBeenCalled();
  });
});
