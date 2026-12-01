import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {
  buildAuthorizeUrl,
  discoverOAuthMetadata,
  exchangeAuthorizationCode,
  generatePkcePair,
  loginWithBrowserOAuth,
  logoutOAuth,
  refreshAccessToken,
  registerDynamicClient,
} from "../src/oauth.mjs";
import { loadCredentials } from "../src/config.mjs";

test("generatePkcePair produces RFC 7636 S256 verifier and challenge", () => {
  const pair = generatePkcePair();
  assert.equal(pair.codeChallengeMethod, "S256");
  assert.match(pair.codeVerifier, /^[A-Za-z0-9_-]{43}$/);
  assert.match(pair.codeChallenge, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(pair.codeVerifier, pair.codeChallenge);
});

test("buildAuthorizeUrl encodes all required OAuth 2.1 PKCE parameters", () => {
  const url = new URL(
    buildAuthorizeUrl({
      authorizationEndpoint: "https://www.vowise.com/api/v1/agent/oauth/authorize",
      clientId: "vdc_test_client",
      redirectUri: "http://127.0.0.1:41234/callback",
      resource: "https://www.vowise.com/api/v1/agent/mcp",
      scopes: ["records:read", "journal:read"],
      codeChallenge: "A".repeat(43),
      state: "state-123",
    }),
  );
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("client_id"), "vdc_test_client");
  assert.equal(url.searchParams.get("resource"), "https://www.vowise.com/api/v1/agent/mcp");
  assert.equal(url.searchParams.get("scope"), "records:read journal:read");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("state"), "state-123");
});

test("end-to-end OAuth 2.1 DCR discovery, loopback login, refresh, and logout", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vowise-agent-oauth-"));
  const credPath = path.join(tmpDir, "credentials.json");
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  let revokedTokens = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString("utf8");
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;

    res.setHeader("Content-Type", "application/json");
    if (req.url === "/.well-known/oauth-protected-resource/api/v1/agent/mcp") {
      res.end(
        JSON.stringify({
          resource: `${base}/api/v1/agent/mcp`,
          authorization_servers: [`${base}/api/v1/agent/oauth`],
          scopes_supported: ["records:read", "journal:read", "matter:read"],
        }),
      );
      return;
    }
    if (req.url === "/.well-known/oauth-authorization-server/api/v1/agent/oauth") {
      res.end(
        JSON.stringify({
          issuer: `${base}/api/v1/agent/oauth`,
          authorization_endpoint: `${base}/api/v1/agent/oauth/authorize`,
          token_endpoint: `${base}/api/v1/agent/oauth/token`,
          revocation_endpoint: `${base}/api/v1/agent/oauth/revoke`,
          registration_endpoint: `${base}/api/v1/agent/oauth/register`,
          code_challenge_methods_supported: ["S256"],
          scopes_supported: ["records:read", "journal:read", "matter:read"],
        }),
      );
      return;
    }
    if (req.url === "/api/v1/agent/oauth/register" && req.method === "POST") {
      const payload = JSON.parse(bodyText);
      res.statusCode = 201;
      res.end(
        JSON.stringify({
          client_id: "vdc_" + "c".repeat(43),
          client_name: payload.client_name,
          redirect_uris: payload.redirect_uris,
          scope: payload.scope,
          token_endpoint_auth_method: "none",
        }),
      );
      return;
    }
    if (req.url === "/api/v1/agent/oauth/token" && req.method === "POST") {
      const params = new URLSearchParams(bodyText);
      if (params.get("grant_type") === "authorization_code") {
        assert.equal(params.get("code"), "vac_test_code");
        assert.ok(params.get("code_verifier"));
        res.end(
          JSON.stringify({
            access_token: "vag_initial_token",
            refresh_token: "var_initial_refresh",
            token_type: "Bearer",
            expires_in: 3600,
            scope: "records:read journal:read",
          }),
        );
        return;
      }
      if (params.get("grant_type") === "refresh_token") {
        assert.equal(params.get("refresh_token"), "var_initial_refresh");
        res.end(
          JSON.stringify({
            access_token: "vag_refreshed_token",
            refresh_token: "var_rotated_refresh",
            token_type: "Bearer",
            expires_in: 3600,
            scope: "records:read journal:read",
          }),
        );
        return;
      }
    }
    if (req.url === "/api/v1/agent/oauth/revoke" && req.method === "POST") {
      const params = new URLSearchParams(bodyText);
      revokedTokens.push(params.get("token"));
      res.statusCode = 200;
      res.end("{}");
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: "not_found" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const meta = await discoverOAuthMetadata({ origin });
  assert.equal(meta.dcrSupported, true);
  assert.equal(meta.registrationEndpoint, `${origin}/api/v1/agent/oauth/register`);

  const dcr = await registerDynamicClient({
    registrationEndpoint: meta.registrationEndpoint,
    redirectUri: "http://127.0.0.1:49999/callback",
    scopes: ["records:read"],
  });
  assert.match(dcr.client_id, /^vdc_/);

  const loginResult = await loginWithBrowserOAuth({
    origin,
    scopes: ["records:read", "journal:read"],
    openBrowser: false,
    credentialsPath: credPath,
    onAuthorizeUrl: (authorizeUrl) => {
      const parsed = new URL(authorizeUrl);
      const redirectUri = parsed.searchParams.get("redirect_uri");
      const state = parsed.searchParams.get("state");
      const callbackUrl = new URL(redirectUri);
      callbackUrl.searchParams.set("code", "vac_test_code");
      callbackUrl.searchParams.set("state", state);
      fetch(callbackUrl).catch(() => {});
    },
  });

  assert.equal(loginResult.authenticated, true);
  assert.deepEqual(loginResult.scopes, ["records:read", "journal:read"]);

  const saved = loadCredentials(credPath);
  assert.equal(saved.accessToken, "vag_initial_token");
  assert.equal(fs.statSync(credPath).mode & 0o777, 0o600);

  const exchanged = await exchangeAuthorizationCode({
    tokenEndpoint: meta.tokenEndpoint,
    clientId: dcr.client_id,
    redirectUri: "http://127.0.0.1:49999/callback",
    resource: meta.mcpUrl,
    code: "vac_test_code",
    codeVerifier: "v".repeat(43),
  });
  assert.equal(exchanged.access_token, "vag_initial_token");

  const refreshed = await refreshAccessToken({
    tokenEndpoint: meta.tokenEndpoint,
    clientId: saved.clientId,
    resource: saved.resource,
    refreshToken: saved.refreshToken,
  });
  assert.equal(refreshed.access_token, "vag_refreshed_token");

  const out = await logoutOAuth({ credentialsPath: credPath });
  assert.equal(out.loggedOut, true);
  assert.equal(out.revokedRemote, true);
  assert.equal(out.removedLocal, true);
  assert.deepEqual(revokedTokens, ["var_initial_refresh"]);
  assert.equal(loadCredentials(credPath), null);
});
