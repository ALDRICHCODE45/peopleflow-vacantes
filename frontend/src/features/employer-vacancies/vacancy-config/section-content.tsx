"use client";

import { useId, type ReactNode } from "react";
import { ActionStatus } from "@/components/feedback/action-status";
import { SectionNoticeContext, useConfigLifecycle } from "./lifecycle";

export function SectionContent({ children }: { children: ReactNode }) {
  const { readOnly } = useConfigLifecycle();
  const id = useId();
  return (
    <SectionNoticeContext.Provider value={readOnly}>
      {readOnly && <ActionStatus id={id} tone="info" text="El proceso de esta vacante finalizó. La configuración está en solo lectura." />}
      {children}
    </SectionNoticeContext.Provider>
  );
}
