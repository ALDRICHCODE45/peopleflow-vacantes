import { describe, expect, it } from "vitest";
import { ADJUSTED_SIDE, analyzeLogoPixels, autoLogoSize, LOGO_SIZE, placeLogo, readLogoSize, type ContentBox } from "./company-logo-fit";

function makePixels(w: number, h: number, fill: (x: number, y: number) => [r: number, g: number, b: number, a: number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = fill(x, y);
      const i = (y * w + x) * 4;
      data[i] = Math.max(0, Math.min(255, r));
      data[i + 1] = Math.max(0, Math.min(255, g));
      data[i + 2] = Math.max(0, Math.min(255, b));
      data[i + 3] = Math.max(0, Math.min(255, a));
    }
  }
  return data;
}

describe("analyzeLogoPixels", () => {
  it("detects an opaque uniform background and returns the plate colour and content box", () => {
    // 20×20 white bg, red square at (5,5)–(14,14)
    const pixels = makePixels(20, 20, (x, y) =>
      x >= 5 && x <= 14 && y >= 5 && y <= 14 ? [255, 0, 0, 255] : [255, 255, 255, 255],
    );
    const result = analyzeLogoPixels(pixels, 20, 20);
    expect(result.type).toBe("solid-bg");
    if (result.type !== "solid-bg") throw new Error("wrong type");
    expect(result.color).toBe("rgb(255, 255, 255)");
    expect(result.contentBox.left).toBeCloseTo(0.25, 1);
    expect(result.contentBox.top).toBeCloseTo(0.25, 1);
    expect(result.contentBox.right).toBeCloseTo(0.25, 1);
    expect(result.contentBox.bottom).toBeCloseTo(0.25, 1);
  });

  it("detects a dark background with a light content area", () => {
    // 20×20 dark-blue bg, white square at (8,8)–(12,12)
    const pixels = makePixels(20, 20, (x, y) =>
      x >= 8 && x <= 12 && y >= 8 && y <= 12 ? [255, 255, 255, 255] : [0, 0, 100, 255],
    );
    const result = analyzeLogoPixels(pixels, 20, 20);
    expect(result.type).toBe("solid-bg");
    if (result.type !== "solid-bg") throw new Error("wrong type");
    expect(result.color).toBe("rgb(0, 0, 100)");
    expect(result.contentBox.left).toBeCloseTo(8 / 20, 1);
    expect(result.contentBox.right).toBeCloseTo((20 - 1 - 12) / 20, 1);
  });

  it("detects a transparent background and returns the content box", () => {
    // 20×20 fully transparent, blue opaque center at (5,5)–(14,14)
    const pixels = makePixels(20, 20, (x, y) =>
      x >= 5 && x <= 14 && y >= 5 && y <= 14 ? [0, 0, 255, 255] : [0, 0, 0, 0],
    );
    const result = analyzeLogoPixels(pixels, 20, 20);
    expect(result.type).toBe("transparent-bg");
    if (result.type !== "transparent-bg") throw new Error("wrong type");
    expect(result.contentBox.left).toBeCloseTo(0.25, 1);
    expect(result.contentBox.top).toBeCloseTo(0.25, 1);
  });

  it("returns passthrough for gradient / non-uniform edges", () => {
    const pixels = makePixels(20, 20, (x, y) => [x * 13, y * 13, 128, 255]);
    expect(analyzeLogoPixels(pixels, 20, 20).type).toBe("passthrough");
  });

  it("tolerates JPEG noise (±20) and still detects a uniform background", () => {
    // Near-white bg with pseudo-random noise, red center
    const pixels = makePixels(20, 20, (x, y) => {
      if (x >= 5 && x <= 14 && y >= 5 && y <= 14) return [255, 0, 0, 255];
      const noise = ((x * 7 + y * 13) % 31) - 15;
      const c = Math.min(255, Math.max(0, 240 + noise));
      return [c, c, c, 255];
    });
    const result = analyzeLogoPixels(pixels, 20, 20);
    expect(result.type).toBe("solid-bg");
  });

  it("returns passthrough for a blank image (no distinguishable content)", () => {
    const pixels = makePixels(20, 20, () => [128, 128, 128, 255]);
    expect(analyzeLogoPixels(pixels, 20, 20).type).toBe("passthrough");
  });

  it("returns passthrough for zero-size or too-small images", () => {
    expect(analyzeLogoPixels(new Uint8ClampedArray(0), 0, 0).type).toBe("passthrough");
    expect(analyzeLogoPixels(new Uint8ClampedArray(16), 2, 2).type).toBe("passthrough");
  });

  it("returns a content box that respects a wide wordmark", () => {
    // 40×10 white bg, dark text from x 2 to 37, y 2 to 7
    const pixels = makePixels(40, 10, (x, y) =>
      x >= 2 && x <= 37 && y >= 2 && y <= 7 ? [30, 30, 30, 255] : [255, 255, 255, 255],
    );
    const result = analyzeLogoPixels(pixels, 40, 10);
    expect(result.type).toBe("solid-bg");
    if (result.type !== "solid-bg") throw new Error("wrong type");
    // Content fills most of the width
    expect(result.contentBox.left).toBeCloseTo(2 / 40, 1);
    expect(result.contentBox.right).toBeCloseTo((40 - 1 - 37) / 40, 1);
    expect(result.contentBox.top).toBeCloseTo(2 / 10, 1);
    expect(result.contentBox.bottom).toBeCloseTo((10 - 1 - 7) / 10, 1);
  });

  it("keeps faint details inside the content box, so they are never cropped", () => {
    // Light grey lettering beside a black mark, on white.
    const pixels = makePixels(40, 40, (x, y) => y < 15 || y > 24 ? [255, 255, 255, 255] : x >= 8 && x <= 15 ? [0, 0, 0, 255] : x >= 20 && x <= 31 ? [235, 235, 235, 255] : [255, 255, 255, 255]);
    const result = analyzeLogoPixels(pixels, 40, 40);
    if (result.type !== "solid-bg") throw new Error("wrong type");
    expect(result.contentBox.right).toBeCloseTo(8 / 40, 2);
  });

  it("takes the background's exact colour even when the logo touches an edge", () => {
    const pixels = makePixels(40, 40, (x, y) => x >= 14 && x <= 25 && y >= 20 ? [255, 255, 255, 255] : [10, 10, 10, 255]);
    expect(analyzeLogoPixels(pixels, 40, 40)).toMatchObject({ type: "solid-bg", color: "rgb(10, 10, 10)" });
  });

  it("does not zoom into a speck", () => {
    const pixels = makePixels(128, 128, (x, y) => x === 60 && y === 60 ? [0, 0, 0, 255] : [255, 255, 255, 255]);
    expect(analyzeLogoPixels(pixels, 128, 128).type).toBe("passthrough");
  });
});

/** The logo's edges in the tile, in percent. */
function edges(box: ContentBox, imageRatio: number, tileRatio: number, size?: number) {
  const place = placeLogo(box, imageRatio, tileRatio, size);
  const [width, height, left, top] = [place.width, place.height, place.left, place.top].map(parseFloat);
  return { left: left + box.left * width, right: 100 - left - (1 - box.right) * width, top: top + box.top * height, bottom: 100 - top - (1 - box.bottom) * height };
}
const square: ContentBox = { top: 0.2, right: 0.2, bottom: 0.2, left: 0.2 };
const wordmark: ContentBox = { top: 0.1, right: 0.02, bottom: 0.1, left: 0.02 };

describe("the size chosen in the adjust step", () => {
  it("is read only from an adjusted file, by its longest side", () => {
    const box = { top: 0.2, right: 0.2, bottom: 0.2, left: 0.2 };
    expect(readLogoSize(box, ADJUSTED_SIDE, 600)).toBeCloseTo(0.8, 5);
    expect(readLogoSize(box, 500, ADJUSTED_SIDE)).toBeCloseTo(0.8, 5);
    for (const side of [512, 1020, 1022, 1024, 2400]) expect(readLogoSize(box, side, side)).toBeUndefined();
  });

  it("scales the logo over the automatic fit, centred", () => {
    const { left, right, top, bottom } = edges(square, 1, 1, 0.6);
    for (const edge of [left, right, top, bottom]) expect(edge).toBeCloseTo((100 - 75 * 0.6) / 2, 1);
  });

  it.each([["a square logo in a square tile", square, 1, 1], ["a wordmark in a square tile", wordmark, 4, 1], ["a wordmark in a 3:1 tile", wordmark, 4, 3]] as const)("never crops at the largest size: %s", (_label, box, imageRatio, tileRatio) => {
    for (const edge of Object.values(edges(box, imageRatio, tileRatio, LOGO_SIZE.max))) expect(edge).toBeGreaterThan(0);
  });

  it.each([["a loose logo", square, 1], ["a tight wordmark", wordmark, 4]] as const)("starts where %s already is, so nothing jumps", (_label, box, imageRatio) => {
    const automatic = edges(box, imageRatio, 1), chosen = edges(box, imageRatio, 1, autoLogoSize(box, imageRatio));
    expect(chosen.left).toBeCloseTo(automatic.left, 1);
    expect(chosen.top).toBeCloseTo(automatic.top, 1);
  });
});
