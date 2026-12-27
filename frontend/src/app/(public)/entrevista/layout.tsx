import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@/features/client-portal/portal.css";
import { metadata as portal, viewport as portalViewport } from "@/app/(public)/portal/layout";

/** As private as the client's portal: never indexed, never previewed, never named in another site's referrer. */
export const metadata: Metadata = { ...portal, title: { absolute: "Tu entrevista" }, description: "Confirma tu entrevista o avisa si no puedes." };
export const viewport: Viewport = portalViewport;

export default function InterviewLayout({ children }: { children: ReactNode }) {
  return children;
}
