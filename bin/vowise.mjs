#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import {
  DEFAULT_READ_SCOPES,
  DEFAULT_RW_SCOPES,
  resolveEndpoints,
} from "../src/config.mjs";
import { VowiseAgentClient } from "../src/client.mjs";
import {
  discoverOAuthMetadata,
  loginWithBrowserOAuth,
  logoutOAuth,
} from "../src/oauth.mjs";
import { analyzeDecisionDraft, getDecisionXrayInfo } from "../src/xray.mjs";
import { runStdioBridge } from "../src/mcp-stdio.mjs";

const require = createRequire(import.meta.url);
const pkg = require("../package.json");

export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else if (token === "-h") {
      flags.help = true;
    } else if (token === "-v") {
      flags.version = true;
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

export function buildClientConfigSnippet(clientName = "generic", origin) {
  const { mcpUrl } = resolveEndpoints(origin);
  const key = String(clientName || "generic").toLowerCase();
  switch (key) {
    case "claude":
    case "claude-code":
      return {
        client: "claude-code",
        command: `claude mcp add --transport http vowise ${mcpUrl}`,
        mcpJson: {
          mcpServers: {
            vowise: { type: "http", url: mcpUrl },
          },
        },
      };
    case "cursor":
      return {
        client: "cursor",
        path: ".cursor/mcp.json",
        config: {
          mcpServers: {
            vowise: { url: mcpUrl },
          },
        },
      };
    case "gemini":
    case "gemini-cli":
      return {
        client: "gemini-cli",
        installExtension: "gemini extensions install https://github.com/jasoncym/vowise-agent",
        settingsSnippet: {
          mcpServers: {
            vowise: { httpUrl: mcpUrl },
          },
        },
      };
    case "chatgpt":
    case "openai":
      return {
        client: "chatgpt",
        remoteMcpUrl: mcpUrl,
        auth: "OAuth 2.1 + PKCE S256 + Dynamic Client Registration (no API key required)",
      };
    case "codex":
      return {
        client: "codex",
        command: `codex mcp add vowise --url ${mcpUrl}`,
      };
    case "openclaw":
      return {
        client: "openclaw",
        installSkill: "npx skills add jasoncym/vowise-agent",
        remoteMcpUrl: mcpUrl,
      };
    default:
      return {
        client: "generic",
        mcpServers: {
          vowise: {
            type: "http",
            url: mcpUrl,
          },
        },
      };
  }
}

function helpText() {
  return `vowise (${pkg.name} v${pkg.version})
Personal Voice Context, Judgment Layer, Decision X-Ray & Voice-to-Video for AI Agents.

USAGE
  vowise <command> [subcommand] [options]

AUTHENTICATION (OAuth 2.1 + PKCE + DCR — Zero API Key)
  vowise auth discover                  Inspect live OAuth 2.1 DCR & supported scopes
  vowise auth login [--rw] [--scope s]  Sign in via browser OAuth 2.1 PKCE
  vowise auth status                    Check active OAuth grant & scopes
  vowise auth logout                    Revoke token and remove local credentials

REMOTE MCP & AGENT SETUP
  vowise mcp url                        Print canonical Remote MCP Streamable HTTP URL
  vowise mcp config [--client name]     Print config snippet (claude|cursor|gemini|chatgpt|codex|openclaw)
  vowise mcp stdio                      Start local stdio-to-Remote-MCP JSON-RPC bridge

DOMAIN COMMANDS
  vowise tools list [--discoverable]    List authorized Vowise Agent tools
  vowise tools call <name> [--args '{}'] Call any authorized tool by name
  vowise journal list|get|recent|weekly|create
  vowise favorites search|get|create
  vowise matters list|get|create|progress
  vowise judgment profile|list|relevant|propose
  vowise records search|get
  vowise captures search
  vowise memory search
  vowise content list|create

DECISION X-RAY (No Login Required)
  vowise xray info [--locale en|zh]     Get 60-second Voice Decision X-Ray tool details
  vowise xray analyze --text "..."      Run local trade-off & blind-spot pre-flight

GLOBAL OPTIONS
  --json                                Output compact/structured JSON
  --origin <https://...>                Override Vowise origin (default: https://www.vowise.com)
  --help, -h                            Show help
  --version, -v                         Show version
`;
}

function printOutput(value, asJson = false) {
  if (asJson || typeof value === "object") {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  } else {
    process.stdout.write(`${String(value)}\n`);
  }
}

export async function runCli(argv = process.argv.slice(2)) {
  const { positionals, flags } = parseArgs(argv);
  if (flags.version) {
    process.stdout.write(`${pkg.version}\n`);
    return 0;
  }
  if (flags.help || positionals.length === 0) {
    process.stdout.write(helpText());
    return 0;
  }

  const [cmd, sub, arg1] = positionals;
  const origin = typeof flags.origin === "string" ? flags.origin : undefined;
  const asJson = Boolean(flags.json);

  if (cmd === "auth") {
    if (sub === "discover") {
      const meta = await discoverOAuthMetadata({ origin });
      printOutput(meta, true);
      return 0;
    }
    if (sub === "login") {
      const scopes =
        typeof flags.scope === "string"
          ? flags.scope.split(/\s+/).filter(Boolean)
          : flags.rw
            ? DEFAULT_RW_SCOPES
            : DEFAULT_READ_SCOPES;
      const result = await loginWithBrowserOAuth({
        origin,
        scopes,
        openBrowser: !flags["no-open"],
        onAuthorizeUrl: (url) => {
          process.stderr.write(`Open this URL to authorize Vowise:\n${url}\n`);
        },
      });
      printOutput(result, true);
      return 0;
    }
    if (sub === "status") {
      const client = new VowiseAgentClient({ origin });
      printOutput(await client.authStatus(), true);
      return 0;
    }
    if (sub === "logout") {
      printOutput(await logoutOAuth(), true);
      return 0;
    }
    throw new Error(`Unknown auth subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "mcp") {
    const endpoints = resolveEndpoints(origin);
    if (sub === "url") {
      printOutput(asJson ? { mcpUrl: endpoints.mcpUrl } : endpoints.mcpUrl, asJson);
      return 0;
    }
    if (sub === "config") {
      const snippet = buildClientConfigSnippet(flags.client || arg1 || "generic", origin);
      printOutput(snippet, true);
      return 0;
    }
    if (sub === "stdio") {
      const client = new VowiseAgentClient({ origin });
      await runStdioBridge({ client });
      return 0;
    }
    throw new Error(`Unknown mcp subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "xray") {
    if (sub === "info" || sub === "url" || !sub) {
      const info = getDecisionXrayInfo({ locale: flags.locale || "en", origin });
      printOutput(sub === "url" && !asJson ? info.url : info, asJson || sub !== "url");
      return 0;
    }
    if (sub === "analyze") {
      let text = typeof flags.text === "string" ? flags.text : "";
      if (!text && typeof flags.file === "string") {
        text = fs.readFileSync(flags.file, "utf8");
      }
      if (!text && arg1) {
        text = arg1;
      }
      const analysis = analyzeDecisionDraft(text, {
        locale: flags.locale || "en",
        origin,
      });
      printOutput(analysis, true);
      return 0;
    }
    throw new Error(`Unknown xray subcommand: ${sub}`);
  }

  const client = new VowiseAgentClient({ origin });

  if (cmd === "tools") {
    if (sub === "list") {
      printOutput(await client.listTools({ discoverable: Boolean(flags.discoverable) }), true);
      return 0;
    }
    if (sub === "call") {
      if (!arg1) throw new Error("Tool name is required: vowise tools call <tool_name>");
      const rawArgs = typeof flags.args === "string"
        ? flags.args
        : typeof flags.arguments === "string"
          ? flags.arguments
          : "{}";
      const parsed = JSON.parse(rawArgs);
      printOutput(await client.callTool(arg1, parsed), true);
      return 0;
    }
    throw new Error(`Unknown tools subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "journal") {
    if (sub === "list") {
      printOutput(
        await client.journalList({
          from: flags.from,
          to: flags.to,
          limit: flags.limit ? Number(flags.limit) : 10,
        }),
        true,
      );
      return 0;
    }
    if (sub === "get") {
      if (!arg1) throw new Error("Journal entry ID is required.");
      printOutput(await client.journalGet(arg1), true);
      return 0;
    }
    if (sub === "recent") {
      printOutput(await client.journalRecent({ days: flags.days ? Number(flags.days) : 7 }), true);
      return 0;
    }
    if (sub === "weekly") {
      if (!flags["week-start"]) throw new Error("--week-start YYYY-MM-DD is required.");
      printOutput(
        await client.journalWeekly({
          weekStart: flags["week-start"],
          timezone: flags.timezone || "UTC",
        }),
        true,
      );
      return 0;
    }
    if (sub === "create") {
      if (!flags.content) throw new Error("--content is required.");
      printOutput(
        await client.journalCreate({
          date: flags.date,
          title: flags.title,
          content: flags.content,
        }),
        true,
      );
      return 0;
    }
    throw new Error(`Unknown journal subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "favorites") {
    if (sub === "search" || sub === "list") {
      printOutput(
        await client.favoritesSearch({
          query: flags.query,
          limit: flags.limit ? Number(flags.limit) : 10,
        }),
        true,
      );
      return 0;
    }
    if (sub === "get") {
      if (!arg1) throw new Error("Favorite ID is required.");
      printOutput(await client.favoritesGet(arg1), true);
      return 0;
    }
    if (sub === "create") {
      if (!flags.title || !flags.content) {
        throw new Error("--title and --content are required.");
      }
      const tags = typeof flags.tags === "string"
        ? flags.tags.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
      printOutput(
        await client.favoritesCreate({ title: flags.title, content: flags.content, tags }),
        true,
      );
      return 0;
    }
    throw new Error(`Unknown favorites subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "matters") {
    if (sub === "list") {
      printOutput(
        await client.mattersList({
          status: flags.status,
          limit: flags.limit ? Number(flags.limit) : 20,
        }),
        true,
      );
      return 0;
    }
    if (sub === "get") {
      if (!arg1) throw new Error("Matter ID is required.");
      printOutput(await client.mattersGet(arg1), true);
      return 0;
    }
    if (sub === "create") {
      if (!flags.title) throw new Error("--title is required.");
      printOutput(
        await client.mattersCreate({
          title: flags.title,
          stage: flags.stage,
          currentBrief: flags.brief,
          nextStepText: flags["next-step"],
        }),
        true,
      );
      return 0;
    }
    if (sub === "progress") {
      if (!arg1 || !flags.summary) {
        throw new Error("Usage: vowise matters progress <matter_id> --summary \"...\"");
      }
      printOutput(
        await client.mattersAppendProgress({
          matterId: arg1,
          summary: flags.summary,
          nextStepText: flags["next-step"],
        }),
        true,
      );
      return 0;
    }
    throw new Error(`Unknown matters subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "judgment") {
    if (sub === "profile") {
      printOutput(await client.judgmentProfile(), true);
      return 0;
    }
    if (sub === "list") {
      printOutput(
        await client.judgmentList({
          kind: flags.kind,
          limit: flags.limit ? Number(flags.limit) : 20,
        }),
        true,
      );
      return 0;
    }
    if (sub === "relevant") {
      if (!flags.query) throw new Error("--query is required.");
      printOutput(
        await client.judgmentRelevant({
          query: flags.query,
          limit: flags.limit ? Number(flags.limit) : 10,
        }),
        true,
      );
      return 0;
    }
    if (sub === "propose") {
      if (!flags.statement) throw new Error("--statement is required.");
      printOutput(
        await client.judgmentPropose({
          kind: flags.kind || "principle",
          statement: flags.statement,
          rationale: flags.rationale,
        }),
        true,
      );
      return 0;
    }
    throw new Error(`Unknown judgment subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "records") {
    if (sub === "search" || sub === "list") {
      printOutput(
        await client.recordsSearch({
          query: flags.query,
          limit: flags.limit ? Number(flags.limit) : 10,
        }),
        true,
      );
      return 0;
    }
    if (sub === "get") {
      if (!arg1) throw new Error("Record ID is required.");
      printOutput(await client.recordsGet(arg1), true);
      return 0;
    }
    throw new Error(`Unknown records subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "captures") {
    if (sub === "search" || sub === "list") {
      printOutput(
        await client.capturesSearch({
          query: flags.query,
          limit: flags.limit ? Number(flags.limit) : 10,
        }),
        true,
      );
      return 0;
    }
    throw new Error(`Unknown captures subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "memory") {
    if (sub === "search") {
      printOutput(
        await client.memorySearch({
          query: flags.query,
          limit: flags.limit ? Number(flags.limit) : 10,
        }),
        true,
      );
      return 0;
    }
    throw new Error(`Unknown memory subcommand: ${sub || "(missing)"}`);
  }

  if (cmd === "content") {
    if (sub === "list" || sub === "search") {
      printOutput(
        await client.contentList({
          query: flags.query,
          limit: flags.limit ? Number(flags.limit) : 10,
        }),
        true,
      );
      return 0;
    }
    if (sub === "create") {
      if (!flags.title || !flags.body) throw new Error("--title and --body are required.");
      printOutput(
        await client.contentCreate({
          title: flags.title,
          body: flags.body,
          channel: flags.channel,
        }),
        true,
      );
      return 0;
    }
    throw new Error(`Unknown content subcommand: ${sub || "(missing)"}`);
  }

  throw new Error(`Unknown command: ${cmd}. Run \`vowise --help\` for usage.`);
}

const isMain =
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname);

if (isMain) {
  runCli().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      process.stderr.write(`Error: ${error?.message || String(error)}\n`);
      process.exitCode = 1;
    },
  );
}
