import crypto from "node:crypto";
import {
  getCredentialsPath,
  loadCredentials,
  resolveEndpoints,
  saveCredentials,
} from "./config.mjs";
import { refreshAccessToken } from "./oauth.mjs";

const FORBIDDEN_IDENTITY_KEYS = new Set([
  "user_uuid",
  "user_id",
  "owner_uuid",
  "owner_id",
  "actor_uuid",
  "account_id",
  "tenant_id",
]);

export class VowiseApiError extends Error {
  constructor(message, { status = 500, code = "api_error", details = null } = {}) {
    super(message);
    this.name = "VowiseApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function assertSafeArguments(args) {
  if (args === undefined || args === null) return {};
  if (typeof args !== "object" || Array.isArray(args)) {
    throw new VowiseApiError("Tool arguments must be a JSON object.", {
      status: 400,
      code: "invalid_arguments",
    });
  }
  for (const key of Object.keys(args)) {
    if (FORBIDDEN_IDENTITY_KEYS.has(key)) {
      throw new VowiseApiError(
        `Argument "${key}" is forbidden; user identity is strictly derived from OAuth credentials.`,
        { status: 400, code: "user_override_blocked" },
      );
    }
  }
  return args;
}

export class VowiseAgentClient {
  constructor({
    origin,
    accessToken = process.env.VOWISE_ACCESS_TOKEN || null,
    credentialsPath = getCredentialsPath(),
    timeoutMs = 20_000,
    fetchImpl = globalThis.fetch,
  } = {}) {
    this.credentialsPath = credentialsPath;
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
    this._explicitToken = accessToken || null;
    const saved = !this._explicitToken ? loadCredentials(credentialsPath) : null;
    this.endpoints = resolveEndpoints(origin || saved?.origin);
  }

  _getStoredCredentials() {
    if (this._explicitToken) return null;
    return loadCredentials(this.credentialsPath);
  }

  _resolveAccessToken() {
    if (this._explicitToken) return this._explicitToken;
    const saved = this._getStoredCredentials();
    if (!saved || !saved.accessToken) {
      throw new VowiseApiError(
        "Not signed in to Vowise. Run `vowise auth login` or set VOWISE_ACCESS_TOKEN.",
        { status: 401, code: "unauthenticated" },
      );
    }
    return saved.accessToken;
  }

  async _tryRefreshToken() {
    if (this._explicitToken) return false;
    const saved = this._getStoredCredentials();
    if (
      !saved ||
      !saved.refreshToken ||
      !saved.tokenEndpoint ||
      !saved.clientId ||
      !saved.resource
    ) {
      return false;
    }
    try {
      const refreshed = await refreshAccessToken({
        tokenEndpoint: saved.tokenEndpoint,
        clientId: saved.clientId,
        resource: saved.resource,
        refreshToken: saved.refreshToken,
        fetchImpl: this.fetchImpl,
      });
      const now = Date.now();
      const updated = {
        ...saved,
        accessToken: refreshed.access_token,
        refreshToken: refreshed.refresh_token || saved.refreshToken,
        scopes: refreshed.scope
          ? String(refreshed.scope).trim().split(/\s+/).filter(Boolean)
          : saved.scopes,
        expiresAt: new Date(
          now + Number(refreshed.expires_in || 3600) * 1000,
        ).toISOString(),
        savedAt: new Date(now).toISOString(),
      };
      saveCredentials(updated, this.credentialsPath);
      return true;
    } catch {
      return false;
    }
  }

  async request(apiPath, { method = "GET", body, retryAuth = true } = {}) {
    const token = this._resolveAccessToken();
    const url = `${this.endpoints.origin}${apiPath}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const headers = {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      };
      let serializedBody;
      if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        serializedBody = JSON.stringify(body);
      }

      const response = await this.fetchImpl(url, {
        method,
        headers,
        body: serializedBody,
        redirect: "manual",
        signal: controller.signal,
      });

      if (response.status === 401 && retryAuth) {
        const refreshed = await this._tryRefreshToken();
        if (refreshed) {
          return this.request(apiPath, { method, body, retryAuth: false });
        }
      }

      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }

      if (!response.ok) {
        const code =
          json?.error?.code ||
          (typeof json?.error === "string" ? json.error : null) ||
          `http_${response.status}`;
        const message =
          json?.error?.message ||
          `Vowise API request failed (${response.status}): ${code}`;
        throw new VowiseApiError(message, {
          status: response.status,
          code,
          details: json,
        });
      }
      return json;
    } catch (error) {
      if (error instanceof VowiseApiError) throw error;
      if (error && error.name === "AbortError") {
        throw new VowiseApiError("Vowise API request timed out.", {
          status: 504,
          code: "timeout",
        });
      }
      throw new VowiseApiError(
        `Network request to Vowise failed: ${error?.message || "unknown error"}`,
        { status: 502, code: "network_error" },
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async authStatus() {
    return this.request("/api/v1/agent/auth/status");
  }

  async listTools({ discoverable = false } = {}) {
    const endpoint = discoverable
      ? "/api/v1/agent/tools/discovery"
      : "/api/v1/agent/tools";
    return this.request(endpoint);
  }

  async callTool(toolName, args = {}) {
    if (typeof toolName !== "string" || !toolName.trim()) {
      throw new VowiseApiError("Tool name is required.", {
        status: 400,
        code: "invalid_arguments",
      });
    }
    const safeArgs = assertSafeArguments(args);
    return this.request("/api/v1/agent/execute", {
      method: "POST",
      body: {
        tool_name: toolName.trim(),
        arguments: safeArgs,
      },
    });
  }

  // --- Journal ---
  journalList({ from, to, limit = 10 } = {}) {
    return this.callTool("list_journal_entries", {
      ...(from ? { from_date: from } : {}),
      ...(to ? { to_date: to } : {}),
      limit,
    });
  }

  journalGet(id) {
    return this.callTool("get_journal_entry", { id });
  }

  journalRecent({ days = 7 } = {}) {
    return this.callTool("get_recent_journal_context", { days });
  }

  journalWeekly({ weekStart, timezone = "UTC" }) {
    return this.callTool("get_journal_weekly_report", {
      week_start: weekStart,
      timezone,
    });
  }

  journalCreate({ date, title, content, idempotencyKey = crypto.randomUUID() }) {
    return this.callTool("create_journal_entry", {
      ...(date ? { date } : {}),
      ...(title ? { title } : {}),
      content,
      idempotency_key: idempotencyKey,
    });
  }

  // --- Favorites ---
  favoritesSearch({ query, limit = 10 } = {}) {
    return this.callTool("search_favorites", {
      ...(query ? { query } : {}),
      limit,
    });
  }

  favoritesGet(id) {
    return this.callTool("get_favorite", { id });
  }

  favoritesCreate({
    title,
    content,
    tags = [],
    idempotencyKey = crypto.randomUUID(),
  }) {
    return this.callTool("create_favorite", {
      title,
      content,
      ...(tags.length ? { tags } : {}),
      idempotency_key: idempotencyKey,
    });
  }

  // --- Matters ---
  mattersList({ status, limit = 20 } = {}) {
    return this.callTool("list_matters", {
      ...(status ? { status } : {}),
      limit,
    });
  }

  mattersGet(id) {
    return this.callTool("get_matter", { id });
  }

  mattersCreate({
    title,
    stage,
    currentBrief,
    nextStepText,
    idempotencyKey = crypto.randomUUID(),
  }) {
    return this.callTool("create_matter", {
      title,
      ...(stage ? { stage } : {}),
      ...(currentBrief ? { current_brief: currentBrief } : {}),
      ...(nextStepText ? { next_step_text: nextStepText } : {}),
      idempotency_key: idempotencyKey,
    });
  }

  mattersAppendProgress({
    matterId,
    summary,
    nextStepText,
    idempotencyKey = crypto.randomUUID(),
  }) {
    return this.callTool("append_matter_progress", {
      matter_id: matterId,
      summary,
      ...(nextStepText ? { next_step_text: nextStepText } : {}),
      idempotency_key: idempotencyKey,
    });
  }

  // --- Personal Judgment Layer ---
  judgmentProfile() {
    return this.callTool("get_judgment_profile", {});
  }

  judgmentList({ kind, limit = 20 } = {}) {
    return this.callTool("list_judgment_items", {
      ...(kind ? { kind } : {}),
      limit,
    });
  }

  judgmentRelevant({ query, limit = 10 }) {
    return this.callTool("get_relevant_judgments", { query, limit });
  }

  judgmentPropose({
    kind = "principle",
    statement,
    rationale,
    idempotencyKey = crypto.randomUUID(),
  }) {
    return this.callTool("propose_judgment_candidate", {
      kind,
      statement,
      ...(rationale ? { rationale } : {}),
      idempotency_key: idempotencyKey,
    });
  }

  // --- Records, Captures, Memory & Content Studio ---
  recordsSearch({ query, limit = 10 } = {}) {
    return this.callTool("search_records", {
      ...(query ? { search: query } : {}),
      limit,
    });
  }

  recordsGet(id) {
    return this.callTool("get_record", { id });
  }

  capturesSearch({ query, limit = 10 } = {}) {
    return this.callTool("search_captures", {
      ...(query ? { query } : {}),
      limit,
    });
  }

  memorySearch({ query, limit = 10 } = {}) {
    return this.callTool("search_learned_memory", {
      ...(query ? { query } : {}),
      limit,
    });
  }

  contentList({ query, limit = 10 } = {}) {
    return this.callTool("search_content_items", {
      ...(query ? { query } : {}),
      limit,
    });
  }

  contentCreate({
    title,
    body,
    channel,
    idempotencyKey = crypto.randomUUID(),
  }) {
    return this.callTool("create_content_item", {
      title,
      body,
      ...(channel ? { channel } : {}),
      idempotency_key: idempotencyKey,
    });
  }
}
