import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyAllManifests } from "../scripts/verify-manifests.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

test("all official marketplace manifests, skill parity, and official logo hashes pass", () => {
  const res = verifyAllManifests();
  assert.equal(res.ok, true);
  assert.equal(res.checked, 10);
});

test("public repository contains zero embedded credentials, private keys, or local home paths", () => {
  const forbiddenPatterns = [
    /gh[opsu]_[A-Za-z0-9]{20,}/,
    /sk-[A-Za-z0-9_-]{20,}/,
    /AKIA[0-9A-Z]{16}/,
    /-----BEGIN [A-Z ]+ PRIVATE KEY-----/,
    /\/Users\/[A-Za-z0-9._-]+\//,
    /\/home\/[A-Za-z0-9._-]+\//,
    /100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\.\d+\.\d+/,
    /192\.168\.\d+\.\d+/,
  ];

  const textExts = new Set([".mjs", ".js", ".json", ".md", ".txt", ".yml", ".yaml", ".svg"]);
  for (const filePath of walkFiles(root)) {
    const ext = path.extname(filePath).toLowerCase();
    const base = path.basename(filePath);
    if (!textExts.has(ext) && base !== "LICENSE") continue;
    if (filePath.endsWith(path.join("test", "manifests.test.mjs"))) continue;
    const content = fs.readFileSync(filePath, "utf8");
    for (const pattern of forbiddenPatterns) {
      assert.doesNotMatch(
        content,
        pattern,
        `Forbidden credential/path pattern ${pattern} found in ${path.relative(root, filePath)}`,
      );
    }
  }
});
