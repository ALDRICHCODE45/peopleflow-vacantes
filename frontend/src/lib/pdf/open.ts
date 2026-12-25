import type { PDFPageProxy } from "pdfjs-dist";

/**
 * The one way this app opens a PDF in the browser. Client only: pdf.js is imported on demand, so it is a separate chunk
 * that only the pages showing a PDF request, and it never runs on the server.
 */
const MAX_PIXEL_RATIO = 3;
/** Images over 16 megapixels are skipped instead of decoded (a CV photo is far below). */
const MAX_IMAGE_PIXELS = 4096 * 4096;

/** The caller destroys `task` when it is done with the document. */
export async function openPdf(data: ArrayBuffer) {
  const pdfjs = await import("pdfjs-dist");
  // The worker ships from this app (the bundler emits it as an asset); nothing loads from a CDN.
  if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const options = {
    data: new Uint8Array(data),
    // pdf.js 6 no longer compiles PDF functions or fonts with eval (the option was removed); kept explicit as a guard
    // should a different pdf.js build ever read it.
    isEvalSupported: false,
    enableXfa: false, // no XFA forms
    // The whole file is already in memory: no range requests, streaming or prefetching.
    disableAutoFetch: true, disableStream: true, disableRange: true,
    useWorkerFetch: false, // the worker never fetches (no CMap, font or wasm downloads)
    pdfBug: false,
    maxImageSize: MAX_IMAGE_PIXELS,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  };
  const task = pdfjs.getDocument(options);
  /**
   * Draws a page `cssWidth` wide for this screen's density; `maxRatio` crops a page taller than that many widths.
   * Annotation appearances only (what a printed page shows): no interactive forms, annotation layer or scripting.
   */
  const draw = async (page: PDFPageProxy, cssWidth: number, maxRatio = Infinity): Promise<HTMLCanvasElement> => {
    const ratio = Math.min(Math.max(globalThis.devicePixelRatio || 1, 1), MAX_PIXEL_RATIO);
    const viewport = page.getViewport({ scale: cssWidth * ratio / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(Math.min(viewport.height, viewport.width * maxRatio)));
    await page.render({ canvas, viewport, annotationMode: pdfjs.AnnotationMode.ENABLE }).promise;
    return canvas;
  };
  return { task, draw };
}
