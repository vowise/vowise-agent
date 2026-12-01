import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildClientConfigSnippet, parseArgs } from "../bin/vowise.mjs";
import { analyzeDecisionDraft, getDecisionXrayInfo } from "../src/xray.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const binPath = path.join(root, "bin", "vowise.mjs");

test("parseArgs parses flags and positionals cleanly", () => {
  const parsed = parseArgs([
    "journal",
    "list",
    "--from",
    "2026-11-01",
    "--limit=5",
    "--json",
  ]);
  assert.deepEqual(parsed.positionals, ["journal", "list"]);
  assert.equal(parsed.flags.from, "2026-11-01");
  assert.equal(parsed.flags.limit, "5");
  assert.equal(parsed.flags.json, true);
});

test("buildClientConfigSnippet outputs canonical Remote MCP URL across ecosystems", () => {
  const clients = ["claude", "cursor", "gemini", "chatgpt", "codex", "openclaw"];
  for (const client of clients) {
    const snippet = buildClientConfigSnippet(client);
    const serialized = JSON.stringify(snippet);
    assert.ok(
      serialized.includes("https://www.vowise.com/api/v1/agent/mcp"),
      `${client} snippet should reference canonical Remote MCP URL`,
    );
  }
});

test("Decision X-Ray works locally with zero login and detects tensions + missing constraints", () => {
  const infoEn = getDecisionXrayInfo({ locale: "en" });
  const infoZh = getDecisionXrayInfo({ locale: "zh" });
  assert.equal(infoEn.url, "https://www.vowise.com/tools/decision-xray/");
  assert.equal(infoZh.url, "https://www.vowise.com/zh/tools/decision-xray/");
  assert.equal(infoEn.authRequired, false);

  const report = analyzeDecisionDraft(
    "Should I ship fast this Friday or refactor the entire module for quality?",
  );
  assert.ok(report.detectedTensions.some((t) => t.id === "speed_vs_depth"));
  assert.ok(report.missingConstraints.length >= 1);
  assert.equal(
    report.interactiveVoiceToolUrl,
    "https://www.vowise.com/tools/decision-xray/",
  );
});

test("CLI executable handles --help, mcp url, mcp config, and xray analyze", () => {
  const help = execFileSync(process.execPath, [binPath, "--help"], {
    encoding: "utf8",
  });
  assert.match(help, /Personal Voice Context/);

  const mcpUrl = execFileSync(process.execPath, [binPath, "mcp", "url"], {
    encoding: "utf8",
  }).trim();
  assert.equal(mcpUrl, "https://www.vowise.com/api/v1/agent/mcp");

  const xrayJson = JSON.parse(
    execFileSync(
      process.execPath,
      [binPath, "xray", "analyze", "--text", "Keep my safe salary or leap into a startup?"],
      { encoding: "utf8" },
    ),
  );
  assert.ok(xrayJson.detectedTensions.some((t) => t.id === "certainty_vs_upside"));
});
