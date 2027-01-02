import type { ColumnKey, Definition } from "./definition";
import type { Piece, Problem } from "./edit";

/** What is open in the panel: a column, something that hangs from it, or what the client receives and sees. */
export type Selection = { piece: Piece | "column" | "client" | "portal" | "advance"; column: ColumnKey; /** A column just made: its name is what comes next. */ fresh?: boolean; /** The panel it was opened from, and how far down it was: there is a way back to it. Nothing when it was opened from the map. */ from?: Selection; top?: number };

export type InVacancy = { id: string; /** By the id of its column. */ people: Readonly<Record<string, number>>; /** By the id of its column: a step with somebody in it is not taken away. */ stepsInUse: Readonly<Record<string, readonly string[]>> };

/** The panel draws its header, its body and its foot; whoever shows it decides where: at the side, or in a sheet on a phone. */
export type PanelProps = {
  definition: Definition;
  selection: Selection;
  problems: Problem[];
  /** A recruiter looks at how the agency works, and changes nothing. */
  readOnly: boolean;
  /** The process of one vacancy, not of a template: some things of it are changed in other sections. */
  vacancy?: InVacancy;
  onChange: (definition: Definition) => void;
  /** Opens something else from here, as the questions from «Nuevos». */
  onSelect: (selection: Selection) => void;
  /** Takes the column away and closes; whoever shows the panel says what happened. */
  onRemoveColumn: (key: ColumnKey) => void;
  onClose: () => void;
};
