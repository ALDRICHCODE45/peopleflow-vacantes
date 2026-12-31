import { ArrowRight, BellRing, CalendarClock, CircleQuestionMark, CalendarX2, Check, Clock3, Hourglass, Link2, MailWarning, MessageCircleQuestion, MessageSquare, ThumbsDown, TriangleAlert, UserStar, Zap, type LucideIcon } from "lucide-react";
import type { InboxItem } from "../model";

/** The icon and the color of each kind; the text says the same, so neither is needed to understand it. */
const MARKS: Readonly<Record<InboxItem["kind"], { icon: LucideIcon; className: string }>> = {
  question: { icon: MessageSquare, className: "bg-brand-selected text-brand-selected-foreground" },
  to_move: { icon: ArrowRight, className: "bg-status-success/14 text-status-success" },
  declined: { icon: ThumbsDown, className: "bg-muted text-muted-foreground" },
  undelivered: { icon: MailWarning, className: "bg-status-danger/12 text-status-danger" },
  overdue: { icon: TriangleAlert, className: "bg-status-review/12 text-status-review" },
  waiting: { icon: Hourglass, className: "bg-status-info/12 text-status-info" },
  interview_how: { icon: CircleQuestionMark, className: "bg-brand-selected text-brand-selected-foreground" },
  interview_next: { icon: ArrowRight, className: "bg-brand-selected text-brand-selected-foreground" },
  interview_declined: { icon: CalendarX2, className: "bg-status-danger/12 text-status-danger" },
  interview_left: { icon: CalendarX2, className: "bg-status-danger/12 text-status-danger" },
  interview_no_link: { icon: Link2, className: "bg-status-review/12 text-status-review" },
  interview_unconfirmed: { icon: CalendarClock, className: "bg-status-review/12 text-status-review" },
  proposed: { icon: Zap, className: "bg-brand-selected text-brand-selected-foreground" },
  arrived: { icon: BellRing, className: "bg-status-info/12 text-status-info" },
  approval: { icon: UserStar, className: "bg-brand-selected text-brand-selected-foreground" },
  approval_question: { icon: MessageCircleQuestion, className: "bg-brand-selected text-brand-selected-foreground" },
  approval_waiting: { icon: Hourglass, className: "bg-status-info/12 text-status-info" },
  team_declined: { icon: ThumbsDown, className: "bg-muted text-muted-foreground" },
  team_approved: { icon: ArrowRight, className: "bg-status-success/14 text-status-success" },
  stalled: { icon: Clock3, className: "bg-status-review/12 text-status-review" },
};
export const markOf = (item: InboxItem) => item.done ? { icon: Check, className: "bg-status-success/14 text-status-success" } : MARKS[item.kind];
