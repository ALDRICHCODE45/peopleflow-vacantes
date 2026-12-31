// Copies the pieces of the avatars (pixitoons) to public/avatares/piezas/<version>/, from the package that is installed,
// so the pages serve them and the repository does not carry 20 MB of pictures. Only the half-size files: nothing here
// draws an avatar larger than 512 px. Runs before `next dev` and `next build`.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const from = join(root, "node_modules", "pixitoons");
const { version } = JSON.parse(readFileSync(join(from, "package.json"), "utf8"));
const to = join(root, "public", "avatares", "piezas", version);
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

const files = readFileSync(join(from, "assets", "SHA256SUMS"), "utf8").split("\n").filter(Boolean)
  .map(line => ({ sum: line.slice(0, 64), name: line.slice(66) }))
  .filter(({ name }) => name === "manifest.json" || name.startsWith("lut/") || name.startsWith("half/"));
if (files.length < 100) throw new Error(`pixitoons ${version}: only ${files.length} files to copy; its folders changed`);
let copied = 0;
for (const { sum, name } of files) {
  const target = join(to, name);
  if (existsSync(target) && sha(readFileSync(target)) === sum) continue;
  const bytes = readFileSync(join(from, "assets", name));
  if (sha(bytes) !== sum) throw new Error(`pixitoons ${version}: ${name} is not the file of the package`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  copied++;
}
console.log(`avatar pieces ${version}: ${files.length} files, ${copied} copied`);
