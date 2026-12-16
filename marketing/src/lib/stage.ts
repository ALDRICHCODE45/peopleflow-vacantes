/** Shared shapes for the node visuals (hero stage, mobile stepper, closing track). Copy lives in the pages. */

export type Audience = 'employer' | 'candidate' | 'talent';

/** Count badge: `cy` = the current node (cyan), `gr` = a real success (green); none = neutral. */
export type Tone = 'cy' | 'gr';

/**
 * State colours for node dots and mock avatars (design/system.md «Presupuesto de color»): done = violet solid,
 * current = cyan (one per mock), pending = violet tonal, success = green (only a real success), plus tinted neutrals
 * for people in mocks (`avatar` keeps white initials ≥ 4.5:1; `tint`/`tintSoft` for avatars without text).
 */
export const STATE = {
  done: 'rgb(var(--pf-brand))',
  current: 'rgb(var(--pf-cyan))',
  pending: 'var(--pf-pending)',
  success: 'rgb(var(--pf-grass))',
  avatar: 'rgb(var(--pf-avatar))',
  avatarSuccess: 'rgb(var(--pf-avatar-success))',
  tint: 'rgb(var(--pf-tint) / 0.7)',
  tintSoft: 'rgb(var(--pf-tint) / 0.45)',
} as const;

export interface StageNode {
  title: string;
  /** Short line under the title. */
  foot: string;
  /** Badge: a count («24») or a step number («01»). */
  count: string;
  /** Dot colour: one of `STATE` (done, current, pending, success). */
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
