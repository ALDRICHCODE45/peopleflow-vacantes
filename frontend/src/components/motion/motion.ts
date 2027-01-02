/** What every movement made from code goes through, so none of them runs for who asked for less motion, in a hidden page or where there is no way to animate. */
export const EASE = { out: "cubic-bezier(0.23, 1, 0.32, 1)", move: "cubic-bezier(0.77, 0, 0.175, 1)" } as const;

export const still = () => typeof window === "undefined" || document.visibilityState === "hidden" || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

export function play(element: Element | null | undefined, frames: Keyframe[], duration: number, easing: string = EASE.out): Animation | null {
  if (!element || typeof element.animate !== "function" || still()) return null;
  return element.animate(frames, { duration, easing });
}

/** What is started with the keyboard is done many times and must not wait: a click made with Enter has no clicks in its count. */
export const byPointer = (event: Event | { nativeEvent: Event } | null | undefined): boolean => {
  const native = event && "nativeEvent" in event ? event.nativeEvent : event;
  return native instanceof MouseEvent && native.detail > 0;
};
