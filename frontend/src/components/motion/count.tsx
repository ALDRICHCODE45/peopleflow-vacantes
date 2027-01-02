"use client";
import { useLayoutEffect, useRef } from "react";
import { play } from "./motion";

/** A figure that changes while somebody looks: the new one comes from below when it grows and from above when it goes down. The first one is just there. */
export function Count({ value, children, className }: { value: number | null | undefined; children?: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null), before = useRef(value);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = value;
    if (was == null || value == null || was === value) return;
    play(ref.current, [{ transform: `translateY(${value > was ? 45 : -45}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], 220);
  }, [value]);
  return <span ref={ref} className={className} style={{ display: "inline-block" }}>{children ?? value}</span>;
}
