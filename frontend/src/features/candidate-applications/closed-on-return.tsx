"use client";
import * as React from "react";
import { Lock } from "lucide-react";
import { StateCard } from "@/components/feedback/state-card";
import { useIdentity } from "@/features/identity/identity-session";
import { buildJobsUrl } from "@/features/jobs/url";
import { takePendingApplication } from "./pending-application";

/** S5: the vacancy closed while the person created their profile; the account is ready, similar vacancies are one click away. */
export function ClosedWhileSigningUp({ title, headingLevel = 2 }: { title: string; headingLevel?: 1 | 2 }) {
  return <StateCard data-pf-application-result icon={Lock} tone="info" headingLevel={headingLevel}
    title="Esta vacante cerró mientras creabas tu perfil." description="Tu cuenta ya está lista."
    primaryAction={{ label: "Ver vacantes similares", href: buildJobsUrl({ q: title }) }} />;
}

/**
 * The page found the vacancy closed (410) before the wizard: a candidate who came back from the apply gate of this
 * vacancy gets the S5 message, everyone else the usual card (`children`). Without a confirmed candidate identity (a
 * visitor, or no identity provider) the usual card stays and the pending vacancy is kept.
 */
export function ClosedOnReturn({ vacancy, children }: { vacancy: { id: string; title: string }; children: React.ReactNode }) {
  const identity = useIdentity();
  const result = identity.result;
  const candidate = identity.status === "ready" && result?.ok === true && result.data.role === "candidate";
  const [returning, setReturning] = React.useState(false);
  React.useEffect(() => { if (candidate && takePendingApplication(vacancy.id)) setReturning(true); }, [candidate, vacancy.id]);
  return returning ? <ClosedWhileSigningUp title={vacancy.title} headingLevel={1} /> : <>{children}</>;
}
