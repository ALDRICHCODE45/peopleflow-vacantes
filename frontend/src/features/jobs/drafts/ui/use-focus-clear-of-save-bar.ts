"use client";

import * as React from "react";

/** Air kept between a focused field and the top of the bar. */
const AIR_PX = 16;
/** The bar's own offset from the bottom edge (`bottom-4`). */
const BAR_OFFSET_PX = 16;

/**
 * The sticky save bar («Cambios sin guardar · Guardar borrador · Publicar vacante») must never cover the field that has
 * focus (audit A3, design/ui-audit/README.md #5, WCAG 2.4.11). The browser only scrolls a focused field into the
 * scrollport, and the bar sits inside it, so on phones the field could land under the bar.
 *
 * The form carries `--pf-draft-bar-space` (the bar's height plus the gap), which its fields use as `scroll-margin-bottom`;
 * when focus lands on a field whose bottom edge reaches the bar, the field is scrolled with `block: "nearest"`, which
 * honours that margin. Works for the page scroll (phones) and the inset scroll area (from md). Fields already clear of
 * the bar, the bar's own controls and anything portalled outside the form (menus, dialogs) are left alone. The scroll
 * is instant, like the browser's own focus scroll, so reduced motion needs nothing extra.
 */
export function useFocusClearOfSaveBar(formRef: React.RefObject<HTMLFormElement | null>, barRef: React.RefObject<HTMLElement | null>) {
  React.useEffect(() => {
    const form = formRef.current;
    const bar = barRef.current;
    if (!form || !bar) return;
    const reserve = () => form.style.setProperty("--pf-draft-bar-space", `${Math.ceil(bar.getBoundingClientRect().height) + BAR_OFFSET_PX + AIR_PX}px`);
    reserve();
    // The bar changes height without a focus change: a rotated phone, a longer status text.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reserve);
    observer?.observe(bar);
    function onFocusIn(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !bar || bar.contains(target)) return;
      const field = target.getBoundingClientRect();
      // Nothing to do for a field with no box (a visually hidden input) or one that already ends above the bar.
      if (field.height === 0 || field.bottom <= bar.getBoundingClientRect().top - AIR_PX) return;
      target.scrollIntoView?.({ block: "nearest" });
    }
    form.addEventListener("focusin", onFocusIn);
    return () => {
      observer?.disconnect();
      form.removeEventListener("focusin", onFocusIn);
    };
  }, [formRef, barRef]);
}
