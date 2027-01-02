/** A value that starts like a formula is never run by the sheet that opens it. */
const cell = (value: string | number | null) => {
  const text = value === null ? "" : String(value), safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
/** Lines as a sheet reads them, with the mark that keeps the accents. */
export const csvText = (lines: readonly (readonly (string | number | null)[])[]) => `\uFEFF${lines.map(line => line.map(cell).join(",")).join("\r\n")}\r\n`;
