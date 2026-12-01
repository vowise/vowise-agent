import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_ORIGIN = "https://www.vowise.com";
export const MCP_PATH = "/api/v1/agent/mcp";
export const OAUTH_ISSUER_PATH = "/api/v1/agent/oauth";
export const PROTECTED_RESOURCE_METADATA_PATH =
  "/.well-known/oauth-protected-resource/api/v1/agent/mcp";
export const AUTH_SERVER_METADATA_PATH =
  "/.well-known/oauth-authorization-server/api/v1/agent/oauth";
export const DECISION_XRAY_PATH = "/tools/decision-xray/";

export const DEFAULT_READ_SCOPES = Object.freeze([
  "records:read",
  "favorites:read",
  "journal:read",
  "captures:read",
  "memory:read",
  "matter:read",
  "judgment:read",
  "about_me:read",
  "content:read",
  "awareness:read",
]);

export const DEFAULT_RW_SCOPES = Object.freeze([
  ...DEFAULT_READ_SCOPES,
  "favorites:create",
  "content:create",
  "content:write",
  "journal:write",
  "matter:write",
  "judgment:propose",
]);

export function normalizeOrigin(raw = DEFAULT_ORIGIN) {
  const value = String(raw || DEFAULT_ORIGIN).trim();
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid Vowise origin URL: ${value}`);
  }
  const isLoopback =
    url.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !isLoopback) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      `Vowise origin must be an HTTPS URL (or loopback HTTP for local testing): ${value}`,
    );
  }
  return url.origin;
}

export function resolveEndpoints(originInput = process.env.VOWISE_ORIGIN) {
  const origin = normalizeOrigin(originInput || DEFAULT_ORIGIN);
  return {
    origin,
    mcpUrl: `${origin}${MCP_PATH}`,
    oauthIssuer: `${origin}${OAUTH_ISSUER_PATH}`,
    protectedResourceMetadataUrl: `${origin}${PROTECTED_RESOURCE_METADATA_PATH}`,
    authServerMetadataUrl: `${origin}${AUTH_SERVER_METADATA_PATH}`,
    decisionXrayUrl: `${origin}${DECISION_XRAY_PATH}`,
    decisionXrayZhUrl: `${origin}/zh${DECISION_XRAY_PATH}`,
    mcpDocsUrl: `${origin}/mcp/`,
    agentsHubUrl: `${origin}/agents/`,
  };
}

export function getCredentialsPath(env = process.env) {
  if (env.VOWISE_CREDENTIALS_PATH) {
    return path.resolve(env.VOWISE_CREDENTIALS_PATH);
  }
  const baseDir =
    env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(baseDir, "vowise-agent", "credentials.json");
}

export function loadCredentials(credentialsPath = getCredentialsPath()) {
  try {
    const raw = fs.readFileSync(credentialsPath, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw error;
  }
}

export function saveCredentials(data, credentialsPath = getCredentialsPath()) {
  const dir = path.dirname(credentialsPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tempPath = `${credentialsPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.renameSync(tempPath, credentialsPath);
  try {
    fs.chmodSync(credentialsPath, 0o600);
  } catch {
    // Best effort on platforms that ignore POSIX chmod.
  }
  return credentialsPath;
}

export function clearCredentials(credentialsPath = getCredentialsPath()) {
  try {
    fs.unlinkSync(credentialsPath);
    return true;
  } catch (error) {
    if (error && error.code === "ENOENT") return false;
    throw error;
  }
}
