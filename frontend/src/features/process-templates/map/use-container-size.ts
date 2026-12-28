import { createContext, useContext, useEffect, useState, type RefObject } from "react";

export type Size = { width: number; height: number };

export const SizeOverrideContext = createContext<Size | null>(null);

export function useContainerSize(ref: RefObject<HTMLElement | null>): Size {
  const override = useContext(SizeOverrideContext);
  const [size, setSize] = useState<Size>(override ?? { width: 0, height: 0 });

  useEffect(() => {
    if (override) return;
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      setSize({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, override]);

  return override ?? size;
}
