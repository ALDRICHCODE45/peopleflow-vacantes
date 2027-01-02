"use client";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { byPointer, EASE, play, still } from "./motion";

/** Later than this the eye has already let go of the card, and something flying would only distract. */
const MEMORY = 1_200, FLIGHT = 320;
let departure: { id: string; box: DOMRect; at: number } | null = null;

/**
 * The title of a card travels to the view it opens. Say what the card is with `data-travel="vacancy:<id>"` (and which part is its name
 * with `data-travel-name`, when it is not all of it), and in the view put the name inside `Arriving` with the same id. Nothing else: who
 * opens it and how does not matter, and when nobody came from a card the title is simply there.
 */
function depart(event: MouseEvent) {
  departure = null;
  const card = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-travel]") : null;
  if (!card || still() || !byPointer(event) || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const box = (card.querySelector("[data-travel-name]") ?? card).getBoundingClientRect();
  if (box.width && box.height) departure = { id: card.dataset.travel!, box, at: performance.now() };
}
/** One listener for the whole page, in the frame of each area. */
export function useDepartures(): void {
  useEffect(() => { document.addEventListener("click", depart, true); return () => document.removeEventListener("click", depart, true); }, []);
}
export function Departures() { useDepartures(); return null; }

/** Where an element ends up, without what its panel is sliding right now. */
function resting(element: Element): DOMRect {
  const box = element.getBoundingClientRect();
  let x = 0, y = 0;
  for (let up: Element | null = element; up; up = up.parentElement) {
    const { translate, transform } = getComputedStyle(up);
    if (translate && translate !== "none") { const [dx = "0", dy = "0"] = translate.split(" "); x += parseFloat(dx) || 0; y += parseFloat(dy) || 0; }
    if (transform && transform !== "none" && typeof DOMMatrixReadOnly !== "undefined") { const { m41, m42 } = new DOMMatrixReadOnly(transform); x += m41; y += m42; }
  }
  return new DOMRect(box.x - x, box.y - y, box.width, box.height);
}

/** The name in the view that was opened. What flies is a copy over everything, so a panel never cuts it; the real one is in its place from the first moment, for who reads and who touches. */
export function Arriving({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null), landing = useRef<(() => void) | null>(null);
  // In every render, because the name may come after its frame; without a departure it is one comparison.
  useLayoutEffect(() => {
    const title = ref.current, from = departure;
    if (!title || from?.id !== id) return;
    departure = null;
    if (performance.now() - from.at > MEMORY || still() || typeof title.animate !== "function") return;
    const to = resting(title);
    if (!to.width || !to.height) return;
    const { font, letterSpacing, lineHeight, color } = getComputedStyle(title), copy = title.cloneNode(true) as HTMLElement;
    copy.setAttribute("aria-hidden", "true");
    copy.dataset.slot = "travel";
    Object.assign(copy.style, {
      position: "fixed", display: "block", left: `${to.x}px`, top: `${to.y}px`, width: `${Math.ceil(to.width) + 2}px`, height: `${Math.ceil(to.height)}px`, margin: "0", zIndex: "70", pointerEvents: "none", transformOrigin: "0 0", overflow: "hidden",
      font, letterSpacing, lineHeight, color,
    });
    document.body.append(copy);
    // The size of the letters, not the one of the box: a long name may take two lines in the card.
    const scale = Math.min(1.25, Math.max(0.6, Math.min(from.box.height, 26) / Math.min(to.height, 34)));
    const flight = play(copy, [{ transform: `translate(${from.box.x - to.x}px, ${from.box.y - to.y}px) scale(${scale})` }, { transform: "none" }], FLIGHT, EASE.out);
    const waiting = play(title, [{ opacity: 0 }, { opacity: 0, offset: 0.94 }, { opacity: 1 }], FLIGHT, "linear");
    const land = () => { copy.remove(); waiting?.cancel(); landing.current = null; };
    if (!flight) { land(); return; }
    flight.onfinish = land;
    landing.current = () => { flight.onfinish = null; flight.cancel(); land(); };
  });
  useEffect(() => () => landing.current?.(), []);
  return <span ref={ref} className={className}>{children}</span>;
}
