import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { VowiseAgentClient, VowiseApiError } from "../src/client.mjs";
import { saveCredentials } from "../src/config.mjs";

test("VowiseAgentClient executes domain tools, blocks owner overrides, and refreshes expired tokens", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vowise-agent-client-"));
  const credPath = path.join(tmpDir, "credentials.json");
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const calls = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString("utf8");
    res.setHeader("Content-Type", "application/json");

    if (req.url === "/api/v1/agent/oauth/token" && req.method === "POST") {
      res.end(
        JSON.stringify({
          access_token: "vag_fresh_token",
          refresh_token: "var_next_refresh",
          token_type: "Bearer",
          expires_in: 3600,
          scope: "journal:read favorites:read matter:read judgment:read",
        }),
      );
      return;
    }

    if (req.headers.authorization === "Bearer vag_expired_token") {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: { code: "unauthenticated", message: "Expired token" } }));
      return;
    }

    if (req.headers.authorization !== "Bearer vag_fresh_token") {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: "unauthenticated" }));
      return;
    }

    if (req.url === "/api/v1/agent/auth/status") {
      res.end(
        JSON.stringify({
          authenticated: true,
          scopes: ["journal:read", "favorites:read", "matter:read", "judgment:read"],
        }),
      );
      return;
    }

    if (req.url === "/api/v1/agent/execute" && req.method === "POST") {
      const payload = JSON.parse(bodyText);
      calls.push(payload);
      res.end(
        JSON.stringify({
          status: "succeeded",
          tool_name: payload.tool_name,
          result: { echoed: payload.arguments },
        }),
      );
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: "not_found" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;

  saveCredentials(
    {
      origin,
      resource: `${origin}/api/v1/agent/mcp`,
      tokenEndpoint: `${origin}/api/v1/agent/oauth/token`,
      clientId: "vdc_" + "a".repeat(43),
      accessToken: "vag_expired_token",
      refreshToken: "var_old_refresh",
      scopes: ["journal:read"],
    },
    credPath,
  );

  const client = new VowiseAgentClient({ origin, credentialsPath: credPath });

  // First request hits 401 -> refreshes automatically -> retries -> succeeds.
  const status = await client.authStatus();
  assert.equal(status.authenticated, true);

  await client.journalList({ from: "2026-11-01", to: "2026-12-01", limit: 5 });
  await client.favoritesSearch({ query: "voice", limit: 3 });
  await client.mattersList({ status: "active" });
  await client.judgmentRelevant({ query: "pricing" });
  await client.contentCreate({ title: "Script", body: "Hook + proof", channel: "shorts" });

  assert.deepEqual(
    calls.map((c) => c.tool_name),
    [
      "list_journal_entries",
      "search_favorites",
      "list_matters",
      "get_relevant_judgments",
      "create_content_item",
    ],
  );
  assert.ok(calls[4].arguments.idempotency_key);

  // Reject owner override arguments before making any network call.
  await assert.rejects(
    () => client.callTool("list_matters", { user_uuid: "other-user" }),
    (err) => err instanceof VowiseApiError && err.code === "user_override_blocked",
  );
});
