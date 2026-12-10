import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BRAIN_MCP_URL = "https://www.vowise.com/api/v1/agent/mcp?profile=brain";
const FULL_MCP_URL = "https://www.vowise.com/api/v1/agent/mcp";

const EXPECTED_HASHES = {
  "assets/logo.svg":
    "71c59af481b01da2c90ec3e58498756f6f0b9579708d39d477cdc39b189e34e2",
  "assets/icon-500.png":
    "244d678d76fe35b77503bac954a4c145517ee5d6c7d50465355bc4e3bec4e813",
  "assets/icon-128.png":
    "16e393d48c9a02d82d86edc50dd059814ea171a14a9fcd3d9fc602a68d1bac27",
  "assets/logo-light-512.png":
    "31ad84050748ef026bfe3e25046eab4caf769daef89687ce02ea422ac34e30f4",
  "assets/logo-dark-512.png":
    "bd39d40458dd75887054e9b84513493d3ca97ff7385ff1f3329a9e4e47ffcc945".length === 64
      ? "bd39d40458dd75887054e9b84513493d3ca97ff7385ff1f3329a9e4e47ffcc945"
      : "",
};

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
  assert(
    pkg.mcpName === "io.github.vowise/vowise-agent",
    "package.json must declare mcpName=io.github.vowise/vowise-agent",
  );

  // 1. Official logo & icon hashes (no hand-drawn SVG substitutes)
  assert(
    sha256("assets/logo.svg") === EXPECTED_HASHES["assets/logo.svg"],
    "assets/logo.svg SHA256 mismatch",
  );
  assert(
    sha256("assets/icon-500.png") === EXPECTED_HASHES["assets/icon-500.png"],
    "assets/icon-500.png SHA256 mismatch",
  );
  assert(
    sha256("assets/icon-128.png") === EXPECTED_HASHES["assets/icon-128.png"],
    "assets/icon-128.png SHA256 mismatch",
  );
  assert(
    fs.statSync(path.join(root, "assets/icon-128.png")).size < 10240,
    "assets/icon-128.png must stay < 10 KB",
  );
  for (const img of [
    "assets/logo-light-512.png",
    "assets/logo-dark-512.png",
    "assets/composer-light-256.png",
    "assets/composer-dark-256.png",
    "assets/vowise-agent-hero-15s.gif",
  ]) {
    assert(fs.existsSync(path.join(root, img)), `missing asset: ${img}`);
  }

  // 2. SKILL.md parity & 3 bundled skills
  const rootSkill = fs.readFileSync(path.join(root, "SKILL.md"), "utf8");
  const nestedSkill = fs.readFileSync(
    path.join(root, "skills", "vowise", "SKILL.md"),
    "utf8",
  );
  assert(
    rootSkill === nestedSkill,
    "SKILL.md and skills/vowise/SKILL.md must be identical",
  );
  assert(
    rootSkill.startsWith("---\nname: vowise\n"),
    "SKILL.md must start with YAML frontmatter",
  );
  for (const sk of ["vowise", "get-started", "voice-to-content"]) {
    const p = path.join(root, "skills", sk, "SKILL.md");
    assert(fs.existsSync(p), `missing bundled skill: skills/${sk}/SKILL.md`);
  }

  // 3. Root plugin.json, mcp.json, server.json, glama.json, smithery.yaml
  const rootPlugin = readJson("plugin.json");
  assert(rootPlugin.name === "vowise", "plugin.json name must be vowise");
  const rootMcp = readJson("mcp.json");
  assert(
    rootMcp.mcpServers?.vowise?.url === BRAIN_MCP_URL,
    "mcp.json must point to ?profile=brain MCP URL",
  );
  const serverJson = readJson("server.json");
  assert(
    serverJson.name === "io.github.vowise/vowise-agent",
    "server.json name mismatch",
  );
  assert(
    serverJson.description.length <= 100,
    "server.json description must be <= 100 chars",
  );
  assert(
    serverJson.remotes?.[0]?.url === BRAIN_MCP_URL,
    "server.json remote must point to ?profile=brain",
  );
  const glama = readJson("glama.json");
  assert(
    Array.isArray(glama.maintainers) && glama.maintainers.length >= 1,
    "glama.json must declare maintainers",
  );
  assert(
    fs.existsSync(path.join(root, "smithery.yaml")),
    "smithery.yaml must exist",
  );

  // 4. Claude plugin manifests
  const claudePlugin = readJson(".claude-plugin/plugin.json");
  const claudeMarket = readJson(".claude-plugin/marketplace.json");
  const claudeMcp = readJson(".claude-plugin/.mcp.json");
  assert(
    claudePlugin.name === "vowise",
    ".claude-plugin/plugin.json name must be vowise",
  );
  assert(
    Array.isArray(claudePlugin.skills) &&
      claudePlugin.skills.includes("./skills/vowise"),
    ".claude-plugin/plugin.json must reference ./skills/vowise",
  );
  assert(
    claudeMcp.mcpServers?.vowise?.url === BRAIN_MCP_URL,
    ".claude-plugin/.mcp.json must point to ?profile=brain MCP URL",
  );
  assert(
    Array.isArray(claudeMarket.plugins) &&
      claudeMarket.plugins[0]?.name === "vowise",
    ".claude-plugin/marketplace.json must declare vowise plugin",
  );

  // 5. Gemini CLI extension manifest
  const geminiExt = readJson("gemini-extension.json");
  assert(
    geminiExt.name === "vowise",
    "gemini-extension.json name must be vowise",
  );
  assert(
    geminiExt.mcpServers?.vowise?.httpUrl === BRAIN_MCP_URL,
    "gemini-extension.json must configure mcpServers.vowise.httpUrl to ?profile=brain",
  );
  assert(
    fs.existsSync(path.join(root, geminiExt.contextFileName || "GEMINI.md")),
    "gemini-extension.json contextFileName must exist",
  );

  // 6. Cursor plugin manifests
  const cursorPlugin = readJson(".cursor-plugin/plugin.json");
  const cursorMarket = readJson(".cursor-plugin/marketplace.json");
  const cursorMcp = readJson(".cursor-plugin/mcp.json");
  assert(
    cursorPlugin.name === "vowise",
    ".cursor-plugin/plugin.json name must be vowise",
  );
  assert(
    cursorPlugin.logo === "assets/icon-500.png",
    ".cursor-plugin/plugin.json must reference assets/icon-500.png",
  );
  assert(
    cursorMcp.vowise?.url === BRAIN_MCP_URL,
    ".cursor-plugin/mcp.json must point to ?profile=brain MCP URL",
  );
  assert(
    Array.isArray(cursorMarket.plugins) &&
      cursorMarket.plugins[0]?.name === "vowise",
    ".cursor-plugin/marketplace.json must declare vowise plugin",
  );

  // 7. ChatGPT connector manifest
  const chatgpt = readJson("chatgpt-connector-manifest.json");
  assert(
    (chatgpt.mcp?.url === BRAIN_MCP_URL || chatgpt.mcp?.url === FULL_MCP_URL) &&
      chatgpt.mcp?.transport === "streamable-http",
    "chatgpt-connector-manifest.json must declare streamable-http MCP URL",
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
  assert(
    grokPlugin.mcpServers?.vowise?.url === BRAIN_MCP_URL,
    ".grok-plugin/plugin.json MCP URL mismatch",
  );
  assert(
    grokMcp.vowise?.url === BRAIN_MCP_URL,
    ".grok-plugin/mcp.json MCP URL mismatch",
  );
  assert(
    grokMarket.plugins?.[0]?.name === "vowise",
    ".grok-plugin/marketplace.json plugin mismatch",
  );

  return { ok: true, checked: 10 };
}

const isMain =
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) ===
    fs.realpathSync(fileURLToPath(import.meta.url));

if (isMain) {
  const result = verifyAllManifests();
  console.log(
    `All ${result.checked} marketplace manifests, 3 skills, and official logo assets verified.`,
  );
}
