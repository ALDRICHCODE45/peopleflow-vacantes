import { CheckIcon } from "lucide-react";
import { requirementBlocks } from "./requirement-blocks";

/** A company's requirements text: items as a list, prose as it was written (S6). */
export function RequirementsText({ text }: { text: string }) {
  return <div className="flex flex-col gap-3">{requirementBlocks(text).map((block, index) => block.kind === "text"
    ? <p key={index} className="whitespace-pre-line break-words">{block.text}</p>
    : <ul key={index} className="flex flex-col gap-3">{block.items.map((item, key) => <li key={key} className="flex min-w-0 gap-2.5">
      <CheckIcon aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary-text" /><span className="min-w-0 break-words">{item}</span>
    </li>)}</ul>)}</div>;
}
