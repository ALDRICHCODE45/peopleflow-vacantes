/** What a requirements text reads as: runs of items (a list) or prose kept in its own lines. */
export type RequirementBlock = { kind: "list"; items: string[] } | { kind: "text"; text: string };

/** A bullet needs a space after it, so «-5 grados» stays text. Numbers («1.») are the author's words and stay in the item. */
const BULLET = /^[•·▪◦‣*–—-]\s+(?=\S)/u;
/** A longer line is prose that happens to have a line break. */
const MAX_ITEM_LENGTH = 180;

const isHeading = (line: string) => line.endsWith(":");
const readsAsItems = (lines: string[]) => lines.length > 1 && lines.every(line => line.length <= MAX_ITEM_LENGTH && !isHeading(line));

function plainLines(lines: string[]): RequirementBlock[] {
  if (readsAsItems(lines)) return [{ kind: "list", items: lines }];
  const [first, ...rest] = lines;
  if (first !== undefined && isHeading(first) && readsAsItems(rest)) return [{ kind: "text", text: first }, { kind: "list", items: rest }];
  return [{ kind: "text", text: lines.join("\n") }];
}

/**
 * Companies write requirements as plain text, mostly one per line (odd/tasks/vacancy-phone.md S6). Those lines, and
 * bulleted ones, become a list; anything else keeps its paragraphs and line breaks. Only the bullet glyph is replaced:
 * no word is dropped or rewritten.
 */
export function requirementBlocks(source: string): RequirementBlock[] {
  const blocks: RequirementBlock[] = [];
  for (const paragraph of source.replace(/\r\n?/gu, "\n").split(/\n\s*\n/u)) {
    const lines = paragraph.split("\n").map(line => line.trim()).filter(Boolean);
    let plain: string[] = [];
    const flush = () => { if (plain.length > 0) blocks.push(...plainLines(plain)); plain = []; };
    let bulleted: string[] | null = null;
    for (const line of lines) {
      if (!BULLET.test(line)) { bulleted = null; plain.push(line); continue; }
      flush();
      const item = line.replace(BULLET, "");
      const last = blocks.at(-1);
      if (bulleted) bulleted.push(item);
      else if (last?.kind === "list" && line === lines[0]) { last.items.push(item); bulleted = last.items; }
      else { bulleted = [item]; blocks.push({ kind: "list", items: bulleted }); }
    }
    flush();
  }
  return blocks;
}
