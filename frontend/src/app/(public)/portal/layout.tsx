import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@/features/client-portal/portal.css";

/** A private place reached from an email: never indexed, never previewed, never named in another site's referrer. */
export const metadata: Metadata = {
  title: { absolute: "Tus candidatos" },
  description: "Revisa a los candidatos que te mandaron y responde.",
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
  // Not "no-referrer": with it browsers send `Origin: null` on the entry form, and the same-origin check refuses it.
  // The token is never in the address of a page, and other sites still get nothing.
  referrer: "same-origin",
  // Phone numbers and dates in the text are not links unless we make them so.
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F5FB" },
    { media: "(prefers-color-scheme: dark)", color: "#0C0912" },
  ],
};

export default function PortalLayout({ children }: { children: ReactNode }) {
  return children;
}
