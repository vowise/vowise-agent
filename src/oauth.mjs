import crypto from "node:crypto";
import http from "node:http";
import { spawn } from "node:child_process";
import {
  DEFAULT_READ_SCOPES,
  clearCredentials,
  getCredentialsPath,
  loadCredentials,
  resolveEndpoints,
  saveCredentials,
} from "./config.mjs";

function base64Url(buffer) {
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function generatePkcePair() {
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(
    crypto.createHash("sha256").update(codeVerifier, "ascii").digest(),
  );
  return {
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: "S256",
  };
}

export function generateState() {
  return base64Url(crypto.randomBytes(24));
}

async function fetchJson(url, options = {}, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(url, {
    redirect: "manual",
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!response.ok) {
    const code =
      (json && typeof json.error === "string" && json.error) ||
      `http_${response.status}`;
    const err = new Error(`Vowise OAuth request failed (${response.status}): ${code}`);
    err.status = response.status;
    err.code = code;
    err.details = json;
    throw err;
  }
  if (!json || typeof json !== "object") {
    throw new Error(`Invalid JSON response from ${url}`);
  }
  return json;
}

export async function discoverOAuthMetadata({
  origin,
  fetchImpl = globalThis.fetch,
} = {}) {
  const endpoints = resolveEndpoints(origin);
  const protectedResource = await fetchJson(
    endpoints.protectedResourceMetadataUrl,
    { method: "GET" },
    fetchImpl,
  );
  const authServer = await fetchJson(
    endpoints.authServerMetadataUrl,
    { method: "GET" },
    fetchImpl,
  );
  return {
    origin: endpoints.origin,
    mcpUrl: protectedResource.resource || endpoints.mcpUrl,
    issuer: authServer.issuer || endpoints.oauthIssuer,
    authorizationEndpoint: authServer.authorization_endpoint,
    tokenEndpoint: authServer.token_endpoint,
    revocationEndpoint: authServer.revocation_endpoint,
    registrationEndpoint: authServer.registration_endpoint || null,
    pkceMethods: authServer.code_challenge_methods_supported || [],
    scopesSupported: authServer.scopes_supported || [],
    dcrSupported: Boolean(authServer.registration_endpoint),
  };
}

export async function registerDynamicClient({
  registrationEndpoint,
  redirectUri,
  scopes = DEFAULT_READ_SCOPES,
  clientName = "vowise-agent CLI",
  fetchImpl = globalThis.fetch,
}) {
  if (!registrationEndpoint) {
    throw new Error(
      "OAuth server did not advertise a registration_endpoint for DCR.",
    );
  }
  const scopeList = Array.isArray(scopes)
    ? scopes
    : String(scopes || "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
  const payload = {
    client_name: clientName,
    redirect_uris: [redirectUri],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: (scopeList.length ? scopeList : DEFAULT_READ_SCOPES).join(" "),
  };
  return fetchJson(
    registrationEndpoint,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    fetchImpl,
  );
}

export function buildAuthorizeUrl({
  authorizationEndpoint,
  clientId,
  redirectUri,
  resource,
  scopes,
  codeChallenge,
  state,
}) {
  const url = new URL(authorizationEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("resource", resource);
  url.searchParams.set(
    "scope",
    Array.isArray(scopes) ? scopes.join(" ") : String(scopes),
  );
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeAuthorizationCode({
  tokenEndpoint,
  clientId,
  redirectUri,
  resource,
  code,
  codeVerifier,
  fetchImpl = globalThis.fetch,
}) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: redirectUri,
    resource,
    code,
    code_verifier: codeVerifier,
  });
  return fetchJson(
    tokenEndpoint,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    },
    fetchImpl,
  );
}

export async function refreshAccessToken({
  tokenEndpoint,
  clientId,
  resource,
  refreshToken,
  scope,
  fetchImpl = globalThis.fetch,
}) {
  const params = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: clientId,
    resource,
    refresh_token: refreshToken,
  });
  if (scope) {
    params.set("scope", Array.isArray(scope) ? scope.join(" ") : String(scope));
  }
  return fetchJson(
    tokenEndpoint,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    },
    fetchImpl,
  );
}

export async function revokeToken({
  revocationEndpoint,
  clientId,
  resource,
  token,
  tokenTypeHint,
  fetchImpl = globalThis.fetch,
}) {
  const params = new URLSearchParams({
    token,
    client_id: clientId,
    resource,
  });
  if (tokenTypeHint) {
    params.set("token_type_hint", tokenTypeHint);
  }
  const response = await fetchImpl(revocationEndpoint, {
    method: "POST",
    redirect: "manual",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: params.toString(),
  });
  if (!response.ok) {
    throw new Error(`Token revocation failed (${response.status})`);
  }
  return { revoked: true };
}

function tryOpenBrowser(url) {
  const platform = process.platform;
  const command =
    platform === "darwin"
      ? ["open", [url]]
      : platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  try {
    const child = spawn(command[0], command[1], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export async function loginWithBrowserOAuth({
  origin,
  scopes = DEFAULT_READ_SCOPES,
  clientName = "vowise-agent CLI",
  openBrowser = true,
  timeoutMs = 300_000,
  credentialsPath = getCredentialsPath(),
  onAuthorizeUrl,
  fetchImpl = globalThis.fetch,
} = {}) {
  const metadata = await discoverOAuthMetadata({ origin, fetchImpl });
  const pkce = generatePkcePair();
  const expectedState = generateState();

  let resolveCallback;
  let rejectCallback;
  const callbackPromise = new Promise((resolve, reject) => {
    resolveCallback = resolve;
    rejectCallback = reject;
  });

  const server = http.createServer((req, res) => {
    try {
      const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
      if (reqUrl.pathname !== "/callback") {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      const error = reqUrl.searchParams.get("error");
      const code = reqUrl.searchParams.get("code");
      const state = reqUrl.searchParams.get("state");
      if (error) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          "<h1>Vowise authorization cancelled</h1><p>You can close this tab and return to your terminal.</p>",
        );
        rejectCallback(new Error(`Authorization denied: ${error}`));
        return;
      }
      if (!code || state !== expectedState) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          "<h1>Invalid OAuth callback</h1><p>State mismatch or missing authorization code.</p>",
        );
        rejectCallback(new Error("Invalid OAuth callback state or missing code."));
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        "<h1>Vowise connected</h1><p>Authorization complete. You can close this tab and return to your terminal.</p>",
      );
      resolveCallback({ code, state });
    } catch (err) {
      rejectCallback(err);
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  const redirectUri = `http://127.0.0.1:${address.port}/callback`;
  const timer = setTimeout(() => {
    rejectCallback(new Error("Timed out waiting for browser OAuth callback."));
  }, timeoutMs);

  try {
    const registration = await registerDynamicClient({
      registrationEndpoint: metadata.registrationEndpoint,
      redirectUri,
      scopes,
      clientName,
      fetchImpl,
    });

    const requestedScopes = String(registration.scope || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const authorizeUrl = buildAuthorizeUrl({
      authorizationEndpoint: metadata.authorizationEndpoint,
      clientId: registration.client_id,
      redirectUri,
      resource: metadata.mcpUrl,
      scopes: requestedScopes,
      codeChallenge: pkce.codeChallenge,
      state: expectedState,
    });

    if (typeof onAuthorizeUrl === "function") {
      onAuthorizeUrl(authorizeUrl);
    }
    if (openBrowser) {
      tryOpenBrowser(authorizeUrl);
    }

    const { code } = await callbackPromise;
    const tokenResponse = await exchangeAuthorizationCode({
      tokenEndpoint: metadata.tokenEndpoint,
      clientId: registration.client_id,
      redirectUri,
      resource: metadata.mcpUrl,
      code,
      codeVerifier: pkce.codeVerifier,
      fetchImpl,
    });

    const now = Date.now();
    const expiresInSec = Number(tokenResponse.expires_in || 3600);
    const stored = {
      origin: metadata.origin,
      resource: metadata.mcpUrl,
      issuer: metadata.issuer,
      tokenEndpoint: metadata.tokenEndpoint,
      revocationEndpoint: metadata.revocationEndpoint,
      clientId: registration.client_id,
      clientName: registration.client_name,
      accessToken: tokenResponse.access_token,
      refreshToken: tokenResponse.refresh_token || null,
      scopes: String(tokenResponse.scope || "")
        .trim()
        .split(/\s+/)
        .filter(Boolean),
      expiresAt: new Date(now + expiresInSec * 1000).toISOString(),
      savedAt: new Date(now).toISOString(),
    };
    saveCredentials(stored, credentialsPath);
    return {
      authenticated: true,
      origin: stored.origin,
      resource: stored.resource,
      clientId: stored.clientId,
      scopes: stored.scopes,
      expiresAt: stored.expiresAt,
      credentialsPath,
    };
  } finally {
    clearTimeout(timer);
    await new Promise((resolve) => server.close(() => resolve()));
  }
}

export async function logoutOAuth({
  credentialsPath = getCredentialsPath(),
  fetchImpl = globalThis.fetch,
} = {}) {
  const existing = loadCredentials(credentialsPath);
  let revokedRemote = false;
  if (
    existing &&
    existing.revocationEndpoint &&
    existing.clientId &&
    existing.resource &&
    (existing.refreshToken || existing.accessToken)
  ) {
    try {
      await revokeToken({
        revocationEndpoint: existing.revocationEndpoint,
        clientId: existing.clientId,
        resource: existing.resource,
        token: existing.refreshToken || existing.accessToken,
        tokenTypeHint: existing.refreshToken ? "refresh_token" : "access_token",
        fetchImpl,
      });
      revokedRemote = true;
    } catch {
      revokedRemote = false;
    }
  }
  const removedLocal = clearCredentials(credentialsPath);
  return { loggedOut: true, revokedRemote, removedLocal };
}
