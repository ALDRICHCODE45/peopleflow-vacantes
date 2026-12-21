import * as React from "react";
import type { Metadata } from "next";
import localFont from "next/font/local";
import { THEME_BOOTSTRAP_SCRIPT } from "@/components/theme/theme-preferences";
import { AppToaster } from "@/components/feedback/app-toaster";
import "./globals.css";

// Geist variable (OFL, ./fonts/Geist-OFL.txt; geist npm package 1.9.0) is the
// product face, self-hosted through next/font/local (no network font
// dependency). --font-heading resolves to it too (globals.css). The marketing
// site (marketing/src/styles/fonts.css) registers the same files with the same
// 100–900 weight axis, so site and app share one typeface.
const geist = localFont({
    src: "./fonts/geist-variable.woff2",
    weight: "100 900",
    style: "normal",
    display: "swap",
    variable: "--font-sans",
});

// Geist Mono variable (same release and license) backs the mono role
// (--font-mono in globals.css: codes, IPs, event types, chart values, eyebrows).
// Few surfaces use it, so it is not preloaded: the face downloads on demand.
const geistMono = localFont({
    src: "./fonts/geist-mono-variable.woff2",
    weight: "100 900",
    style: "normal",
    display: "swap",
    preload: false,
    variable: "--font-geist-mono",
});

export const metadata: Metadata = {
    title: {
        default: "PeopleFlow",
        template: "%s | PeopleFlow",
    },
    description:
        "Descubre vacantes en PeopleFlow y encuentra tu próxima oportunidad.",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html
            lang="es-MX"
            className={`${geist.variable} ${geistMono.variable} ${geist.className}`}
            // The pre-paint theme bootstrap mutates <html> before React hydrates;
            // suppressHydrationWarning keeps that mutation from being reported as a
            // hydration mismatch.
            suppressHydrationWarning
        >
            {/* Pre-paint theme bootstrap: resolves the persisted manual choice (or
          the OS preference) into the dark class / data-theme attribute before
          first paint. It renders as the FIRST element of <body> — valid HTML
          placement inside the React tree — and runs parser-blocking before
          any following content is parsed, so neither the server render nor
          hydration reads browser state. A <script> directly under <html> is
          invalid placement and trips the Next hydration-error overlay. */}
            <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
                <script data-pf-theme-bootstrap="">
                    {THEME_BOOTSTRAP_SCRIPT}
                </script>
                {children}
                <AppToaster />
            </body>
        </html>
    );
}
