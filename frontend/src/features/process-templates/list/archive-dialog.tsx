"use client";

import { useState } from "react";
import { Archive } from "lucide-react";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import type { Template } from "../definition";
import { archiveText } from "./texts";

export function ArchiveDialog({ template, templates, recommendedId, onOpenChange, onConfirm }: { template: Template | null; templates: Template[]; recommendedId: string | null; onOpenChange: (open: boolean) => void; onConfirm: () => Promise<void> }) {
  const [pending, setPending] = useState(false);
  async function confirm() {
    setPending(true);
    await onConfirm();
    setPending(false);
  }
  return <ConfirmActionDialog open={!!template} onOpenChange={next => { if (!pending) onOpenChange(next); }} onConfirm={confirm} icon={Archive} title={template ? `¿Archivar «${template.name}»?` : ""}
    description={template ? archiveText(template, templates, recommendedId) : ""} confirmLabel="Archivar" pending={pending} pendingLabel="Archivando…" tone="destructive" />;
}
