import { ArrowRightLeft, BadgeCheck, Bell, Brain, CalendarDays, Clock, Eye, Flag, ListChecks, ListOrdered, LockKeyhole, MessageCircleQuestion, Ellipsis, ScanFace, ShieldCheck, ThumbsUp, Trophy, UserRoundCheck, UserRoundPlus, UserStar, Zap, type LucideIcon } from "lucide-react";
import type { Column, Purpose } from "./definition";
import type { Selection } from "./selection";

/** The same drawing for the same thing in the map, its pieces and its panels. */
const PURPOSES: Record<Purpose, LucideIcon> = { internal_validation: ShieldCheck, client_approval: ThumbsUp, client_interview: CalendarDays, other: Ellipsis };
export const PURPOSE_ICONS = PURPOSES;

export function columnIcon(column: Column): LucideIcon {
  if (column.purpose) return PURPOSES[column.purpose];
  switch (column.key) {
    case "new": return UserRoundPlus;
    case "screening": return ScanFace;
    case "screening_ok": return UserRoundCheck;
    case "in_process": return ArrowRightLeft;
    case "placement": return Trophy;
    default: return BadgeCheck;
  }
}

export const PIECE_ICONS: Record<Exclude<Selection["piece"], "column">, LucideIcon> = {
  approval: UserStar, questions: MessageCircleQuestion, psychometric: Brain, interview: CalendarDays, checklist: ListChecks, max_days: Clock, substates: ListOrdered, needs: LockKeyhole, delivered: Flag, client: ThumbsUp, portal: Eye, notice: Bell, advance: Zap,
};
