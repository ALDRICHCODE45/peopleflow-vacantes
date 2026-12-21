import { notFound } from "next/navigation";
import { fixtureNames, teamDataSource } from "@/features/vacancy-team/model";

export default async function Page({ params, searchParams }: { params?: Promise<{ jobId: string }>; searchParams: Promise<{ fixture?: string; state?: string }> }) {
  const source = teamDataSource(process.env.NODE_ENV, process.env.NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE);
  if (source === "api") {
    if (!params) notFound();
    const { TeamApi } = await import("@/features/vacancy-team/api");
    return <TeamApi vacancyId={(await params).jobId} />;
  }
  const { fixture, state } = await searchParams;
  const selected = fixtureNames.find(name => name === fixture) ?? "owner";
  // Fixtures are reachable only in development with NEXT_PUBLIC_VACANCY_TEAM_PROTOTYPE=1 (see teamDataSource).
  const { TeamPrototype } = await import("@/features/vacancy-team/prototype");
  return <TeamPrototype key={`${selected}-${state ?? "content"}`} fixture={selected} state={state} />;
}
