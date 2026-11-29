"use client";

import * as React from "react";

/**
 * The island's router path for controls rendered inside the server results
 * (the per-page select): same pending state, announcement and focus handling
 * as a page link. Without the island (isolated renders) it falls back to a
 * document navigation.
 */
export type JobsNavigation = { navigate: (url: string) => void; pending: boolean };

export const JobsNavigationContext = React.createContext<JobsNavigation | null>(null);

const documentNavigation: JobsNavigation = { navigate: url => window.location.assign(url), pending: false };

export function useJobsNavigation(): JobsNavigation {
  return React.useContext(JobsNavigationContext) ?? documentNavigation;
}
