"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MobileSectionList } from "@/features/employer-vacancies/vacancy-config/mobile-list";
import { sectionSkeletons } from "@/features/employer-vacancies/vacancy-config/shell";

export default function Page() {
  const router = useRouter();
  const pathname = usePathname();

  // Only for whoever types this address on a computer. Every link goes straight to its section: a page that sends somewhere else
  // while a click on another tab is on its way races with it («Rendered more hooks than during the previous render»).
  useEffect(() => {
    if (pathname && window.matchMedia("(min-width: 768px)").matches) {
      router.replace(`${pathname.replace(/\/$/, "")}/proceso`);
    }
  }, [router, pathname]);

  return (
    <>
      <div className="md:hidden">
        <MobileSectionList />
      </div>
      {/* Desktop: skeleton of the section while the replace navigates */}
      <div className="hidden md:flex md:flex-col md:gap-5" aria-hidden="true">
        {sectionSkeletons("proceso")}
      </div>
    </>
  );
}
