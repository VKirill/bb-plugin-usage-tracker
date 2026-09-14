import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import type { ProviderUsage, UsageWindow } from "./usage.ts";

const REFRESH_INTERVAL_MS = 5 * 60_000;
const FETCH_TIMEOUT_MS = 10_000;
const QUOTA_LIMIT_URL = "https://api.z.ai/api/monitor/usage/quota/limit";
const AUTH_PATH = `${homedir()}/.local/share/opencode/auth.json`;
const AUTH_PROVIDER_ID = "zai-coding-plan";

let cached: ProviderUsage = unavailableUsage("unauthenticated");
let refreshInFlight: Promise<void> | null = null;
let intervalStarted = false;

function unavailableUsage(
  status: "unauthenticated" | "error",
  message = "GLM usage is unavailable.",
): ProviderUsage {
  return {
    id: "glm",
    name: "GLM",
    status,
    accountEmail: null,
    planLabel: null,
    message,
    windows: [],
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function numberValue(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function resetTimeValue(record: Record<string, unknown>): string | null {
  const ms = numberValue(record, "nextResetTime");
  if (ms === null || ms <= 0) return null;
  return new Date(ms).toISOString();
}

function unitLabel(unit: number | null, count: number | null): string | null {
  switch (unit) {
    case 1:
      return count === 1 ? "Daily limit" : `Daily limit (${count}d)`;
    case 2:
      return count === 1 ? "Weekly limit" : `Weekly limit (${count}w)`;
    case 3:
      return count === null ? "Hourly limit" : `${count}-hour limit`;
    case 5:
      return count === 1 ? "Monthly limit" : `Monthly limit (${count}m)`;
    case 6:
      return count === 1 ? "Weekly limit" : `Weekly limit (${count}w)`;
    default:
      return null;
  }
}

function normalizeLimit(value: unknown): UsageWindow | null {
  const record = asRecord(value);
  if (record === null) return null;
  const percentage = numberValue(record, "percentage");
  if (percentage === null) return null;

  const type = typeof record.type === "string" ? record.type : "";
  let label: string;
  if (type === "TOKENS_LIMIT") {
    label =
      unitLabel(numberValue(record, "unit"), numberValue(record, "number")) ??
      "Token limit";
  } else if (type === "TIME_LIMIT") {
    label =
      unitLabel(numberValue(record, "unit"), numberValue(record, "number")) ??
      "Tool usage limit";
    if (label === "Monthly limit") label = "MCP tools (monthly)";
  } else {
    label = type !== "" ? type : "Limit";
  }

  return {
    label,
    usedPercent: percentage,
    barPercent: Math.min(100, Math.max(0, percentage)),
    resetsAt: resetTimeValue(record),
    cost: null,
  };
}

export function normalizeGlmQuotaPayload(
  payload: unknown,
): ProviderUsage {
  const root = asRecord(payload);
  const data = asRecord(root?.data) ?? root;
  const limits = asRecord(data)?.limits;
  if (!Array.isArray(limits)) {
    throw new TypeError("GLM quota payload must contain a limits array");
  }
  const windows: UsageWindow[] = [];
  for (const limit of limits) {
    const normalized = normalizeLimit(limit);
    if (normalized !== null) windows.push(normalized);
  }
  if (windows.length === 0) {
    throw new TypeError("GLM quota payload contained no usage windows");
  }
  const level = typeof data?.level === "string" ? data.level.trim() : "";
  const planLabel =
    level === "" ? "GLM Coding Plan" : `GLM Coding ${level.charAt(0).toUpperCase()}${level.slice(1)}`;
  return {
    id: "glm",
    name: "GLM",
    status: "ok",
    accountEmail: null,
    planLabel,
    message: null,
    windows,
  };
}

async function readAuthToken(): Promise<string | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(AUTH_PATH, "utf8"));
    const record = asRecord(parsed);
    const provider = asRecord(record?.[AUTH_PROVIDER_ID]);
    const key = provider?.key;
    return typeof key === "string" && key.trim() !== "" ? key.trim() : null;
  } catch {
    return null;
  }
}

async function fetchQuotaLimit(
  authToken: string,
): Promise<ProviderUsage> {
  const parsedUrl = new URL(QUOTA_LIMIT_URL);
  return fetch(parsedUrl, {
    headers: {
      Authorization: authToken,
      "Accept-Language": "en-US,en",
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).then(async (response) => {
    const body = await response.text();
    if (!response.ok) {
      throw new Error(`GLM quota endpoint returned HTTP ${response.status}`);
    }
    return normalizeGlmQuotaPayload(JSON.parse(body));
  });
}

export async function refreshGlmUsage(): Promise<void> {
  if (refreshInFlight !== null) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const authToken = await readAuthToken();
      if (authToken === null) {
        cached = unavailableUsage(
          "unauthenticated",
          "No zai-coding-plan key in opencode auth. Run `opencode auth login`, then refresh usage.",
        );
        return;
      }
      cached = await fetchQuotaLimit(authToken);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[usage-tracker] GLM probe failed: ${message}`);
      cached = unavailableUsage("error", `Unable to read GLM usage: ${message}`);
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export function getCachedGlmUsage(): ProviderUsage {
  if (!intervalStarted) {
    intervalStarted = true;
    const interval = setInterval(() => void refreshGlmUsage(), REFRESH_INTERVAL_MS);
    interval.unref?.();
  }
  void refreshGlmUsage();
  return cached;
}
