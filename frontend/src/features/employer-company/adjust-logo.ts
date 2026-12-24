import { ADJUSTED_SIDE, LOGO_SHARE, type ContentBox, type LogoFit } from "@/components/brand/company-logo-fit";

/** The adjusted file (`width` × `height`) and where the whole original image is drawn in it. */
export type AdjustFrame = { width: number; height: number; x: number; y: number; imageWidth: number; imageHeight: number };

/**
 * Frames the logo with the same margin on its four sides, so that `size` can be read back from the file (`readLogoSize`). The frame follows
 * the logo's shape: a wide wordmark stays wide for the careers header.
 */
export function adjustFrame(box: ContentBox, imageWidth: number, imageHeight: number, size: number): AdjustFrame {
  const width = imageWidth * (1 - box.left - box.right), height = imageHeight * (1 - box.top - box.bottom);
  const longest = Math.max(width, height);
  const margin = longest * (1 / (LOGO_SHARE * size) - 1) / 2;
  const scale = ADJUSTED_SIDE / (longest + 2 * margin);
  return {
    width: Math.round((width + 2 * margin) * scale),
    height: Math.round((height + 2 * margin) * scale),
    x: (margin - box.left * imageWidth) * scale,
    y: (margin - box.top * imageHeight) * scale,
    imageWidth: imageWidth * scale,
    imageHeight: imageHeight * scale,
  };
}

/** The logo at the chosen size on its own background, as a PNG: lossless and with transparency. */
export async function adjustLogo(image: HTMLImageElement, fit: Exclude<LogoFit, { type: "passthrough" }>, size: number, name: string): Promise<File> {
  const frame = adjustFrame(fit.contentBox, image.naturalWidth, image.naturalHeight, size);
  const canvas = document.createElement("canvas");
  canvas.width = frame.width;
  canvas.height = frame.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas unavailable");
  if (fit.type === "solid-bg") {
    context.fillStyle = fit.color;
    context.fillRect(0, 0, frame.width, frame.height);
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(image, frame.x, frame.y, frame.imageWidth, frame.imageHeight);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("canvas not encoded");
  return new File([blob], `${name.replace(/\.[^.]*$/, "")}.png`, { type: "image/png" });
}
