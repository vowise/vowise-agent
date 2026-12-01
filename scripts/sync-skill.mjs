import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "SKILL.md");
const dest = path.join(root, "skills", "vowise", "SKILL.md");

fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.copyFileSync(src, dest);
console.log(`Synced ${path.relative(root, src)} -> ${path.relative(root, dest)}`);
