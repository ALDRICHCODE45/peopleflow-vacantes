import type { DraftEditFailureReason } from "@/features/jobs/drafts/reopen/load";

/** Why something of a vacancy could not be read, as the state of the page says it. */
export function pipelineLoadReason(reason: string): DraftEditFailureReason {
  switch (reason) {
    case "unauthenticated": case "forbidden": case "not_found": case "company_inactive": case "company_not_active":
    case "no_response": case "server_error": case "unrecognized_response": return reason;
    default: return "unrecognized_response";
  }
}
