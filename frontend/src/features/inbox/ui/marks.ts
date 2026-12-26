import { ArrowRight, Check, Clock3, Hourglass, MailWarning, MessageSquare, ThumbsDown, TriangleAlert, type LucideIcon } from "lucide-react";
import type { InboxItem } from "../model";

/** The icon and the color of each kind; the text says the same, so neither is needed to understand it. */
const MARKS: Readonly<Record<InboxItem["kind"], { icon: LucideIcon; className: string }>> = {
  question: { icon: MessageSquare, className: "bg-brand-selected text-brand-selected-foreground" },
  to_move: { icon: ArrowRight, className: "bg-status-success/14 text-status-success" },
  declined: { icon: ThumbsDown, className: "bg-muted text-muted-foreground" },
  undelivered: { icon: MailWarning, className: "bg-status-danger/12 text-status-danger" },
  overdue: { icon: TriangleAlert, className: "bg-status-review/12 text-status-review" },
  waiting: { icon: Hourglass, className: "bg-status-info/12 text-status-info" },
  stalled: { icon: Clock3, className: "bg-status-review/12 text-status-review" },
};
export const markOf = (item: InboxItem) => item.done ? { icon: Check, className: "bg-status-success/14 text-status-success" } : MARKS[item.kind];
