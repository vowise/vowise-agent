import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CANONICAL_MCP_URL = "https://www.vowise.com/api/v1/agent/mcp";
const EXPECTED_LOGO_SVG_SHA256 =
  "71c59af481b01da2c90ec3e58498756f6f0b9579708d39d477cdc39b189e34e2";
const EXPECTED_ICON_PNG_SHA256 =
  "244d678d76fe35b77503bac954a4c145517ee5d6c7d50465355bc4e3bec4e813";

function readJson(relPath) {
  const full = path.join(root, relPath);
  return JSON.parse(fs.readFileSync(full, "utf8"));
}

function sha256(relPath) {
  const bytes = fs.readFileSync(path.join(root, relPath));
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function assert(cond, message) {
  if (!cond) {
    throw new Error(`Manifest validation failed: ${message}`);
  }
}

export function verifyAllManifests() {
  const pkg = readJson("package.json");
  assert(pkg.license === "MIT", "package.json license must be MIT");
  assert(Boolean(pkg.bin?.vowise), "package.json must expose bin.vowise");

  // 1. Official logo hashes (no hand-drawn SVG substitutes)
  assert(
    sha256("assets/logo.svg") === EXPECTED_LOGO_SVG_SHA256,
    "assets/logo.svg SHA256 mismatch",
  );
  assert(
    sha256("assets/icon-500.png") === EXPECTED_ICON_PNG_SHA256,
    "assets/icon-500.png SHA256 mismatch",
  );

  // 2. SKILL.md parity between root and skills/vowise/SKILL.md
  const rootSkill = fs.readFileSync(path.join(root, "SKILL.md"), "utf8");
  const nestedSkill = fs.readFileSync(
    path.join(root, "skills", "vowise", "SKILL.md"),
    "utf8",
  );
  assert(rootSkill === nestedSkill, "SKILL.md and skills/vowise/SKILL.md must be identical");
  assert(rootSkill.startsWith("---\nname: vowise\n"), "SKILL.md must start with YAML frontmatter");

  // 3. Root mcp.json
  const rootMcp = readJson("mcp.json");
  assert(rootMcp.vowise?.url === CANONICAL_MCP_URL, "mcp.json must point to canonical MCP URL");

  // 4. Claude plugin manifests
  const claudePlugin = readJson(".claude-plugin/plugin.json");
  const claudeMarket = readJson(".claude-plugin/marketplace.json");
  const claudeMcp = readJson(".claude-plugin/.mcp.json");
  assert(claudePlugin.name === "vowise", ".claude-plugin/plugin.json name must be vowise");
  assert(
    Array.isArray(claudePlugin.skills) && claudePlugin.skills.includes("./skills/vowise"),
    ".claude-plugin/plugin.json must reference ./skills/vowise",
  );
  assert(
    claudeMcp.mcpServers?.vowise?.url === CANONICAL_MCP_URL,
    ".claude-plugin/.mcp.json must point to canonical MCP URL",
  );
  assert(
    Array.isArray(claudeMarket.plugins) && claudeMarket.plugins[0]?.name === "vowise",
    ".claude-plugin/marketplace.json must declare vowise plugin",
  );

  // 5. Gemini CLI extension manifest
  const geminiExt = readJson("gemini-extension.json");
  assert(geminiExt.name === "vowise", "gemini-extension.json name must be vowise");
  assert(
    geminiExt.mcpServers?.vowise?.httpUrl === CANONICAL_MCP_URL,
    "gemini-extension.json must configure mcpServers.vowise.httpUrl",
  );
  assert(
    fs.existsSync(path.join(root, geminiExt.contextFileName || "GEMINI.md")),
    "gemini-extension.json contextFileName must exist",
  );

  // 6. Cursor plugin manifests
  const cursorPlugin = readJson(".cursor-plugin/plugin.json");
  const cursorMarket = readJson(".cursor-plugin/marketplace.json");
  const cursorMcp = readJson(".cursor-plugin/mcp.json");
  assert(cursorPlugin.name === "vowise", ".cursor-plugin/plugin.json name must be vowise");
  assert(cursorPlugin.logo === "assets/logo.svg", ".cursor-plugin/plugin.json must reference assets/logo.svg");
  assert(cursorMcp.vowise?.url === CANONICAL_MCP_URL, ".cursor-plugin/mcp.json must point to canonical MCP URL");
  assert(
    Array.isArray(cursorMarket.plugins) && cursorMarket.plugins[0]?.name === "vowise",
    ".cursor-plugin/marketplace.json must declare vowise plugin",
  );

  // 7. ChatGPT connector manifest
  const chatgpt = readJson("chatgpt-connector-manifest.json");
  assert(
    chatgpt.mcp?.url === CANONICAL_MCP_URL && chatgpt.mcp?.transport === "streamable-http",
    "chatgpt-connector-manifest.json must declare canonical streamable-http MCP URL",
  );
  assert(
    chatgpt.oauth?.flow === "oauth2.1-pkce-dcr",
    "chatgpt-connector-manifest.json must declare oauth2.1-pkce-dcr",
  );
  assert(
    Array.isArray(chatgpt.evaluation?.positiveTestCases) &&
      chatgpt.evaluation.positiveTestCases.length >= 5 &&
      Array.isArray(chatgpt.evaluation?.negativeTestCases) &&
      chatgpt.evaluation.negativeTestCases.length >= 3,
    "chatgpt-connector-manifest.json must include >=5 positive and >=3 negative test cases",
  );

  // 8. Grok plugin manifests
  const grokPlugin = readJson(".grok-plugin/plugin.json");
  const grokMcp = readJson(".grok-plugin/mcp.json");
  const grokMarket = readJson(".grok-plugin/marketplace.json");
  assert(grokPlugin.mcpServers?.vowise?.url === CANONICAL_MCP_URL, ".grok-plugin/plugin.json MCP URL mismatch");
  assert(grokMcp.vowise?.url === CANONICAL_MCP_URL, ".grok-plugin/mcp.json MCP URL mismatch");
  assert(grokMarket.plugins?.[0]?.name === "vowise", ".grok-plugin/marketplace.json plugin mismatch");

  return { ok: true, checked: 8 };
}

const isMain =
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));

if (isMain) {
  const result = verifyAllManifests();
  console.log(`All ${result.checked} marketplace manifests and assets verified.`);
}
