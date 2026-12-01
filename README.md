<p align="center">
  <img src="./assets/logo.svg" alt="Vowise" width="72" height="72" />
</p>

# Vowise Agent (`@vowise/agent`)

**Personal Voice Context & Judgment Layer + Voice-to-Video for AI Agents.**

Most AI agents start every chat with amnesia. They do not know what you talked through on your morning walk, which principles you refuse to compromise on, or which long-running projects matter most this month.

`vowise-agent` connects your coding and writing agents to your [Vowise](https://www.vowise.com) account through **zero-API-key OAuth 2.1 Remote MCP**, a cross-client **Agent Skill (`SKILL.md`)**, and a lightweight **MIT CLI** with zero third-party runtime dependencies.

- **Remote MCP Endpoint (Streamable HTTP)**: `https://www.vowise.com/api/v1/agent/mcp`
- **Authentication**: OAuth 2.1 + PKCE (`S256`) + RFC 7591 Dynamic Client Registration (no manual API keys)
- **Zero-Login Tool**: [60-Second Voice Decision X-Ray](https://www.vowise.com/tools/decision-xray/)
- **Guide & Agent Integrations**: [vowise.com/mcp](https://www.vowise.com/mcp/) · [vowise.com/agents](https://www.vowise.com/agents/)

---

## Core Capabilities (English / 中文核心特性摘要)

| Capability | English Summary | 中文核心能力 |
| --- | --- | --- |
| **Personal Voice Context** | Search and read voice recordings, daily journals, weekly reviews, Favorites, and web Captures with source citations. | **个人语音上下文记忆**：按日期与关键词检索你的语音记录、日记、周报、收藏卡与网页剪藏，回答有据可查。 |
| **Judgment Layer & Matters** | Query confirmed personal principles, values, and active project mainlines (`Matters`), or submit reversible pending proposals. | **个人判断层与主线**：调用已确认的原则、目标与活跃主线（Matters），写操作默认提案或可撤销，绝不静默覆盖真值。 |
| **Voice-to-Video & Content Studio** | Turn raw spoken memos and Favorites into structured short-video scripts, carousels, and multi-channel drafts in Content Studio. | **出口成片与内容草稿**：直接基于你的真实口述与收藏灵感生成短视频脚本、图文滑动卡与多平台内部草稿。 |
| **60-Second Decision X-Ray** | Run a zero-login trade-off and blind-spot check locally via CLI or on the web before committing to a major decision. | **60 秒语音思维 X 光**：免登录快速照出纠结决策背后的隐藏取舍与盲区，并可联动判断层校验是否违背个人原则。 |
| **Zero-Key OAuth 2.1 MCP** | Fine-grained 44-scope consent, RFC 9728 / RFC 8414 discovery, PKCE S256, and truthful `readOnlyHint` / `destructiveHint` tool annotations. | **免 API Key OAuth 2.1 授权**：支持 44 项细粒度读写权限、浏览器一键同意、安全撤销与标准化工具风险标注。 |

---

## Quick Start (60 Seconds)

### 1. Install the Agent Skill (`skills.sh` / OpenClaw / Claude Code / Cursor / Codex / Gemini)

```bash
npx skills add jasoncym/vowise-agent
```

### 2. Connect the Hosted Remote MCP Server (Zero API Key)

Remote MCP URL:

```text
https://www.vowise.com/api/v1/agent/mcp
```

#### Claude Code

```bash
claude mcp add --transport http vowise https://www.vowise.com/api/v1/agent/mcp
```

Or add the bundled Claude plugin marketplace from this repository:

```text
/plugin marketplace add jasoncym/vowise-agent
```

#### Gemini CLI Extension

```bash
gemini extensions install https://github.com/jasoncym/vowise-agent
```

#### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "vowise": {
      "url": "https://www.vowise.com/api/v1/agent/mcp"
    }
  }
}
```

#### ChatGPT Connectors

Add a custom remote MCP connector pointing to `https://www.vowise.com/api/v1/agent/mcp`. ChatGPT discovers the OAuth 2.1 metadata automatically, registers dynamically via RFC 7591 DCR, and opens the Vowise consent page in your browser. See [`chatgpt-connector-manifest.json`](./chatgpt-connector-manifest.json) for full metadata and test cases.

#### OpenAI Codex CLI

```bash
codex mcp add vowise --url https://www.vowise.com/api/v1/agent/mcp
```

---

## CLI Usage

Requires Node.js 20+. Zero external runtime dependencies.

```bash
# Run directly from GitHub or after installing @vowise/agent
npx github:jasoncym/vowise-agent --help

# Inspect live OAuth 2.1 metadata and supported scopes (no login needed)
vowise auth discover

# Browser OAuth 2.1 PKCE login (read-only by default; pass --rw for read+write)
vowise auth login
vowise auth login --rw

# Check active OAuth grant and scopes
vowise auth status

# Read journals, Favorites, Matters, and Personal Judgment
vowise journal recent --days 7
vowise favorites search --query "launch"
vowise matters list --status active
vowise judgment relevant --query "pricing"

# Create a Favorite note or append Matter progress (with automatic idempotency keys)
vowise favorites create --title "Walk idea" --content "Turn 60-second voice notes into short-form video scripts."
vowise matters progress <matter-id> --summary "Published public agent skill" --next-step "Submit to connector directories"

# Zero-login Decision X-Ray pre-flight
vowise xray info
vowise xray analyze --text "Should I ship the simple MVP this week or spend two more months refactoring?"

# Print MCP configuration for any client or run a local stdio bridge
vowise mcp config --client cursor
vowise mcp stdio
```

---

## Supported Ecosystem Manifests

This repository ships spec-checked manifests at standard paths:

- **skills.sh & ClawHub**: [`SKILL.md`](./SKILL.md) and [`skills/vowise/SKILL.md`](./skills/vowise/SKILL.md)
- **Claude Code / Claude Plugin**: [`.claude-plugin/plugin.json`](./.claude-plugin/plugin.json), [`.claude-plugin/marketplace.json`](./.claude-plugin/marketplace.json), [`.claude-plugin/.mcp.json`](./.claude-plugin/.mcp.json)
- **Gemini CLI Extension**: [`gemini-extension.json`](./gemini-extension.json) and [`GEMINI.md`](./GEMINI.md)
- **Cursor Marketplace**: [`.cursor-plugin/plugin.json`](./.cursor-plugin/plugin.json), [`.cursor-plugin/marketplace.json`](./.cursor-plugin/marketplace.json), [`.cursor-plugin/mcp.json`](./.cursor-plugin/mcp.json)
- **ChatGPT / OpenAI Connector**: [`chatgpt-connector-manifest.json`](./chatgpt-connector-manifest.json)
- **Grok Plugin**: [`.grok-plugin/plugin.json`](./.grok-plugin/plugin.json), [`.grok-plugin/marketplace.json`](./.grok-plugin/marketplace.json), [`.grok-plugin/mcp.json`](./.grok-plugin/mcp.json)

---

## Security & Privacy Model

- **Zero API keys to paste or leak**: Uses OAuth 2.1 Authorization Code + PKCE (`S256`) with token binding to `https://www.vowise.com/api/v1/agent/mcp`.
- **Least-privilege scopes**: Default login requests read scopes only. Write scopes must be explicitly approved in the browser consent screen.
- **No silent identity overrides**: Client and server reject owner-override arguments (`user_uuid`, `account_id`, `tenant_id`, etc.).
- **Local credentials stored with `0600` permissions**: Tokens stay in `~/.config/vowise-agent/credentials.json` and can be revoked immediately with `vowise auth logout`.

---

## Development & Tests

```bash
npm test
npm run verify:manifests
npm pack --dry-run
```

## License

MIT — see [`LICENSE`](./LICENSE).
