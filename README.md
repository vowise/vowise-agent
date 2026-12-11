<p align="center">
  <img src="./assets/icon-500.png" alt="Vowise" width="72" height="72" />
</p>

# Vowise Agent (`@vowise/agent`)

**Personal Voice Brain & Decision Memory for AI Agents (Zero-Key OAuth 2.1 Remote MCP + Skills + MIT CLI).**

[![vowise/vowise-agent MCP server](https://glama.ai/mcp/servers/vowise/vowise-agent/badges/score.svg)](https://glama.ai/mcp/servers/vowise/vowise-agent)
[![skills.sh](https://skills.sh/b/vowise/vowise-agent)](https://skills.sh/vowise/vowise-agent)
[![Install Vowise MCP in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](cursor://anysphere.cursor-deeplink/mcp/install?name=vowise&config=eyJ1cmwiOiJodHRwczovL3d3dy52b3dpc2UuY29tL2FwaS92MS9hZ2VudC9tY3A%2FcHJvZmlsZT1icmFpbiJ9)

Most AI chats start with amnesia. They do not know what you talked through on your walk, which notes you saved last month, or which personal principles you refuse to trade away.

`vowise-agent` connects Claude Code, Cursor, Codex, Gemini CLI, ChatGPT, and OpenClaw to your [Vowise](https://www.vowise.com) personal voice brain through **zero-API-key OAuth 2.1 Remote MCP**, three cross-client **Agent Skills** (`vowise`, `get-started`, `voice-to-content`), and a lightweight **MIT CLI** with zero third-party runtime dependencies.

<p align="center">
  <img src="./assets/vowise-agent-hero-15s.gif" alt="Vowise Agent 15-second demo: zero-key OAuth 2.1 MCP and voice-to-content workflow" width="840" />
</p>

- **Default Remote MCP (`?profile=brain`)**: `https://www.vowise.com/api/v1/agent/mcp?profile=brain` — **16 core read/write tools + 3 progressive router tools (19 compact slots)** reaching all **116 visible tools** on demand.
- **Full Workspace Endpoint**: `https://www.vowise.com/api/v1/agent/mcp` (all 116 tools listed up front).
- **Authentication**: OAuth 2.1 + PKCE (`S256`) + RFC 7591 Dynamic Client Registration (default `personal_brain_readonly` 7 read-only scopes; optional `collaborative_readwrite` 13 reversible scopes; manage or revoke anytime at [`vowise.com/settings/connections`](https://www.vowise.com/settings/connections)).
- **No CLI? Try Free First**: [60-Second Voice Decision X-Ray (No Login)](https://www.vowise.com/tools/decision-xray/) · [Full MCP Guide](https://www.vowise.com/mcp/) · [156 Agent Workflows](https://www.vowise.com/agents/)

---

## The 4-Step Loop

1. **Speak for 60 seconds**: Capture walking thoughts, decisions, and daily reflections in Vowise on mobile, desktop, or web.
2. **Build a structured voice brain**: Keep voice journals, Favorites, active project mainlines (`Matters`), learned memory, and confirmed decision principles in one searchable archive.
3. **Connect any AI in one click**: Point Cursor, Claude Code, Codex, Gemini CLI, or ChatGPT to `?profile=brain` with zero API keys to copy or rotate.
4. **Keep your judgment**: Ask your AI to review your week, check new ideas against your confirmed principles, or draft posts from real spoken memos.

---

## Quick Start (60 Seconds)

### 1. Install All 3 Bundled Agent Skills (`skills.sh` / OpenClaw / Claude Code / Cursor / Codex / Gemini)

```bash
npx skills add vowise/vowise-agent
```

Installs:
- `skills/vowise` — core voice brain retrieval, journaling, Matters, and progressive capability routing across all 116 tools.
- `skills/get-started` — cold-start onboarding checklist for first connection and first voice journal entry.
- `skills/voice-to-content` — turn raw spoken memos and Favorites into structured drafts via progressive tool discovery.

### 2. Connect the Hosted Remote MCP Server (`?profile=brain`)

Default URL (19 compact slots, well under Cursor's 40-tool soft limit):

```text
https://www.vowise.com/api/v1/agent/mcp?profile=brain
```

#### Cursor (One-Click or `.cursor/mcp.json`)

Click the **Install Vowise MCP in Cursor** badge above, or add to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "vowise": {
      "url": "https://www.vowise.com/api/v1/agent/mcp?profile=brain"
    }
  }
}
```

#### Claude Code

```bash
claude mcp add --transport http vowise "https://www.vowise.com/api/v1/agent/mcp?profile=brain"
```

Or add the bundled Claude plugin marketplace from this repository:

```text
/plugin marketplace add vowise/vowise-agent
```

#### Gemini CLI Extension

```bash
gemini extensions install https://github.com/vowise/vowise-agent
```

#### OpenAI Codex CLI

```bash
codex mcp add vowise --url "https://www.vowise.com/api/v1/agent/mcp?profile=brain"
```

#### ChatGPT / Claude Custom Connector

Add a custom remote MCP connector pointing to `https://www.vowise.com/api/v1/agent/mcp?profile=brain`. Discovery and Dynamic Client Registration run automatically via OAuth 2.1 + PKCE. See [`chatgpt-connector-manifest.json`](./chatgpt-connector-manifest.json) for test cases and metadata.

---

## Paste Your First Prompt After Connecting

Copy any of these right into Claude, Cursor, Codex, or ChatGPT:

1. **Weekly Review (Read-Only)**:
   `Summarize my Vowise voice journals from the past 7 days and list the open decisions I mentioned.`
2. **Decision Check Against Personal Principles**:
   `Check my Vowise decision principles and active Matters before I commit to this new project.`
3. **Recall Spoken Ideas & Favorites**:
   `Search my Vowise voice memos and Favorites for everything I said about pricing and positioning.`
4. **Personal Brain Briefing**:
   `Give me a quick briefing on my Vowise personal brain, active Matters, and confirmed decision principles.`
5. **Turn a Walk Memo into a Draft**:
   `Turn my latest Vowise voice memo into an X thread outline and save it as a draft in Content Studio.`

---

## Core Capabilities (English / 中文核心特性摘要)

| Capability | English Summary | 中文核心能力 |
| --- | --- | --- |
| **16 Core Brain Tools** | Read and reversibly edit voice journals, Favorites, active Matters, learned memory, and judgment proposals. | **16 个核心读写编辑工具**：检索并可逆编辑语音日记、收藏卡、活跃主线（Matters）、习得记忆与判断原则提案。 |
| **3 Progressive Router Tools** | `discover_vowise_tools`, `call_vowise_read_tool`, and `call_vowise_action_tool` unlock all 116 visible tools (Content Studio, Campaigns, Captures, Records, Tasks) without bloating your model context. | **3 个渐进式能力路由工具**：保持仅 19 槽位轻量上下文，按需直通全量 116 项工具，不撑爆窗口。 |
| **Step-Up OAuth & Safety** | Starts on `personal_brain_readonly` (7 scopes); optional `collaborative_readwrite` (13 reversible scopes) excludes deletes, health, people-sensitive scopes, and auto-posting. | **最小权限与增量补权**：默认 7 项只读授权；越权返回 `scope_denied` 触发增量审批，默认排除删除、健康与自动外发社媒。 |
| **60-Second Decision X-Ray** | Run a zero-login trade-off and blind-spot check locally via CLI or on the web before committing to a major decision. | **60 秒语音思维 X 光**：免登录快速照出决策背后的隐性取舍与盲区。 |

---

## CLI Usage

Requires Node.js 20+. Zero external runtime dependencies.

```bash
# Run directly from GitHub or after installing @vowise/agent
npx github:vowise/vowise-agent --help

# Inspect live OAuth 2.1 metadata and supported scopes (no login needed)
vowise auth discover

# Browser OAuth 2.1 PKCE login (read-only by default; pass --rw for reversible read+write)
vowise auth login
vowise auth login --rw

# Read journals, Favorites, Matters, and Personal Judgment
vowise journal recent --days 7
vowise favorites search --query "launch"
vowise matters list --status active
vowise judgment relevant --query "pricing"

# Zero-login Decision X-Ray pre-flight
vowise xray info
vowise xray analyze --text "Should I ship the simple MVP this week or spend two more months refactoring?"

# Print MCP configuration for any client or run a local stdio bridge
vowise mcp config --client cursor
vowise mcp stdio
```

---

## Supported Ecosystem Manifests

This repository ships schema-checked manifests at standard paths:

- **Official MCP Registry**: [`server.json`](./server.json) (`io.github.vowise/vowise-agent`)
- **Agent Plugins Open Standard (v1.0)**: [`plugin.json`](./plugin.json) and [`mcp.json`](./mcp.json)
- **Glama & Smithery**: [`glama.json`](./glama.json) and [`smithery.yaml`](./smithery.yaml)
- **skills.sh & ClawHub**: [`SKILL.md`](./SKILL.md), [`skills/vowise/SKILL.md`](./skills/vowise/SKILL.md), [`skills/get-started/SKILL.md`](./skills/get-started/SKILL.md), [`skills/voice-to-content/SKILL.md`](./skills/voice-to-content/SKILL.md)
- **Claude Code / Claude Plugin**: [`.claude-plugin/plugin.json`](./.claude-plugin/plugin.json), [`.claude-plugin/marketplace.json`](./.claude-plugin/marketplace.json), [`.claude-plugin/.mcp.json`](./.claude-plugin/.mcp.json)
- **Cursor Marketplace**: [`.cursor-plugin/plugin.json`](./.cursor-plugin/plugin.json), [`.cursor-plugin/marketplace.json`](./.cursor-plugin/marketplace.json), [`.cursor-plugin/mcp.json`](./.cursor-plugin/mcp.json)
- **Gemini CLI Extension**: [`gemini-extension.json`](./gemini-extension.json) and [`GEMINI.md`](./GEMINI.md)
- **ChatGPT Connector**: [`chatgpt-connector-manifest.json`](./chatgpt-connector-manifest.json)
- **Grok Plugin**: [`.grok-plugin/plugin.json`](./.grok-plugin/plugin.json), [`.grok-plugin/marketplace.json`](./.grok-plugin/marketplace.json), [`.grok-plugin/mcp.json`](./.grok-plugin/mcp.json)

---

## Account, Pricing & Privacy

- **Account & Free Trial**: Requires a Vowise account. Eligible new Web accounts start with **300 free credits (7 days)** to test voice capture and AI workflows; optional paid plans are listed at [`vowise.com/pricing`](https://www.vowise.com/pricing/).
- **Privacy & Zero Training**: Vowise does not train first-party or third-party AI models on your private voice recordings or notes. See our [Privacy Policy](https://www.vowise.com/privacy-policy/), [Terms of Service](https://www.vowise.com/terms-of-service/), [Subprocessors](https://www.vowise.com/subprocessors/), and [Contact & Support](https://www.vowise.com/contact/).
- **Local Credentials**: CLI tokens stay in `~/.config/vowise-agent/credentials.json` (`0600`) and can be revoked anytime via `vowise auth logout` or [`vowise.com/settings/connections`](https://www.vowise.com/settings/connections).

## Development & Tests

```bash
npm test
npm run verify:manifests
npm pack --dry-run
```

## License

MIT — see [`LICENSE`](./LICENSE).
