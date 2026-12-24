"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useReadingViewport } from "@/components/public-board/phone-viewport";

/** Height of the sticky board header: a pay behind it is already out of sight. */
const HEADER = 56;

/** vacancy-phone S4: the bar repeats the pay only once the main one (`data-pf-main-pay`) has scrolled above the screen. */
export function ApplyBarPay({ children }: { children: ReactNode }) {
  const reading = useReadingViewport();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!reading) { setShown(false); return; }
    const pay = document.querySelector("[data-pf-main-pay]");
    if (!pay || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      const last = entries.at(-1);
      if (last) setShown(!last.isIntersecting && last.boundingClientRect.top < HEADER);
    }, { rootMargin: `-${HEADER}px 0px 0px` });
    observer.observe(pay);
    return () => observer.disconnect();
  }, [reading]);
  return <div data-pf-bar-pay="" data-shown={shown} aria-hidden={shown ? undefined : true} className="grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(.16,1,.3,1)] group-has-[[data-applied],[data-company-session]]/bar:hidden data-[shown=true]:grid-rows-[1fr] data-[shown=true]:opacity-100 motion-reduce:transition-none">
    <div className="overflow-hidden">{children}</div>
  </div>;
}
