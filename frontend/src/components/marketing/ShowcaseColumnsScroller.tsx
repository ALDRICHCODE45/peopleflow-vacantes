"use client";

import * as React from "react";

/**
 * Showcase kanban columns. From sm up the server-supplied grid classes apply
 * unchanged (2 columns, 4 from lg). Below sm the same columns become a
 * horizontal scroll-snap row (~78% width each) with a decorative position
 * indicator; the row is a named, keyboard-focusable region only while it
 * actually scrolls, so desktop gains no extra tab stop.
 */
export function ShowcaseColumnsScroller({
  className,
  label,
  children,
}: {
  className: string;
  label: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const count = React.Children.count(children);
  const [active, setActive] = React.useState(0);
  const [scrollable, setScrollable] = React.useState(false);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setScrollable(node.scrollWidth > node.clientWidth + 1);
    const onScroll = () => {
      const first = node.firstElementChild as HTMLElement | null;
      if (!first) return;
      const gap = parseFloat(getComputedStyle(node).columnGap) || 0;
      const step = first.getBoundingClientRect().width + gap;
      if (step > 0) setActive(Math.min(count - 1, Math.round(node.scrollLeft / step)));
    };
    measure();
    node.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      node.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
    };
  }, [count]);

  return (
    <>
      <div
        ref={ref}
        data-pf-scroll-x=""
        className={className}
        {...(scrollable ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}
      >
        {children}
      </div>
      <div aria-hidden="true" className="flex justify-center gap-1.5 pb-4 sm:hidden">
        {Array.from({ length: count }, (_, index) => (
          <span
            key={index}
            className={
              index === active
                ? "h-1.5 w-[18px] rounded-full bg-brand transition-[width] motion-reduce:transition-none"
                : "h-1.5 w-1.5 rounded-full bg-line transition-[width] motion-reduce:transition-none"
            }
          />
        ))}
      </div>
    </>
  );
}
