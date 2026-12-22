"use client";

import dynamic from "next/dynamic";
import type { FloatingLinesVariant } from "./floating-lines-shaders";

const FloatingLines = dynamic(() => import("./FloatingLines").then(m => m.FloatingLines), {
  ssr: false,
  loading: () => <div data-floating-lines-host="" data-floating-lines-state="deferred" aria-hidden="true" className="absolute inset-0" />,
});

export function LazyFloatingLines({ variant }: { variant: FloatingLinesVariant }) {
  return <FloatingLines variant={variant} />;
}
