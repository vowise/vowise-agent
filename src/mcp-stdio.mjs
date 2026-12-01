import readline from "node:readline";
import { VowiseAgentClient } from "./client.mjs";

const SUPPORTED_PROTOCOL_VERSION = "2025-03-26";

function writeFrame(output, payload) {
  output.write(`${JSON.stringify(payload)}\n`);
}

export async function forwardMcpJsonRpc(client, rpcRequest) {
  const response = await client.fetchImpl(client.endpoints.mcpUrl, {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      Authorization: `Bearer ${client._resolveAccessToken()}`,
    },
    body: JSON.stringify(rpcRequest),
    redirect: "manual",
  });

  if (response.status === 401) {
    const refreshed = await client._tryRefreshToken();
    if (refreshed) {
      return forwardMcpJsonRpc(client, rpcRequest);
    }
  }

  const contentType = response.headers.get("content-type") || "";
  const raw = await response.text();

  if (!response.ok) {
    return {
      jsonrpc: "2.0",
      id: rpcRequest.id ?? null,
      error: {
        code: -32001,
        message: `Vowise Remote MCP returned HTTP ${response.status}`,
        data: raw.slice(0, 500),
      },
    };
  }

  if (contentType.includes("text/event-stream")) {
    const dataLines = raw
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    const last = dataLines[dataLines.length - 1];
    return last ? JSON.parse(last) : null;
  }

  return raw.trim() ? JSON.parse(raw) : null;
}

export async function runStdioBridge({
  input = process.stdin,
  output = process.stdout,
  client = new VowiseAgentClient(),
} = {}) {
  const rl = readline.createInterface({ input, crlfDelay: Infinity });

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      writeFrame(output, {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      continue;
    }

    // Notifications without an id do not expect a JSON-RPC response.
    const isNotification = msg.id === undefined;

    if (msg.method === "ping") {
      if (!isNotification) {
        writeFrame(output, { jsonrpc: "2.0", id: msg.id, result: {} });
      }
      continue;
    }

    if (msg.method === "notifications/initialized") {
      continue;
    }

    try {
      const remoteReply = await forwardMcpJsonRpc(client, msg);
      if (!isNotification && remoteReply) {
        writeFrame(output, remoteReply);
      }
    } catch (error) {
      if (msg.method === "initialize" && !isNotification) {
        writeFrame(output, {
          jsonrpc: "2.0",
          id: msg.id,
          result: {
            protocolVersion: SUPPORTED_PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: { name: "vowise-agent-stdio-bridge", version: "0.1.0" },
          },
        });
        continue;
      }
      if (!isNotification) {
        writeFrame(output, {
          jsonrpc: "2.0",
          id: msg.id,
          error: {
            code: -32000,
            message: error?.message || "Vowise MCP bridge error",
          },
        });
      }
    }
  }
}
