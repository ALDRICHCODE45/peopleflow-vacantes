/** Shared shapes for the node visuals (hero stage, mobile stepper, closing track). Copy lives in the pages. */

export type Audience = 'employer' | 'candidate' | 'talent';

/** `cy` = active/cyan count, `gr` = done/green count; none = neutral. */
export type Tone = 'cy' | 'gr';

export interface StageNode {
  title: string;
  /** Short line under the title. */
  foot: string;
  /** Badge: a count («24») or a step number («01»). */
  count: string;
  /** Dot colour (node palette: #9336ea, #22d3ee, #d946ef, #22c55e). */
  color: string;
  tone?: Tone;
  /** Avatar colours in the desktop stage. */
  avatars?: string[];
}

export interface Stat {
  value: string;
  label: string;
}

export interface Proof {
  title: string;
  text?: string;
}
