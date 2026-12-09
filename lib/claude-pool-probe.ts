import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { PooledAccountUsage, ProviderUsage, UsageWindow } from "./usage.ts";

const execFileAsync = promisify(execFile);

const ANTHROPIC_USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const ANTHROPIC_OAUTH_BETA = "oauth-2025-04-20";
const KEYCHAIN_SERVICE_PREFIX = "Claude Code-credentials";
const HOST_CACHE_TTL_MS = 2 * 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

export interface ClaudePoolQuotaBucket {
  group: string;
  window: string;
  usedPct?: number;
  remainingPct: number;
  resetsAt: string | null;
  locked?: boolean;
}

export interface RawClaudePoolAccount {
  id: string;
  label: string;
  enabled: boolean;
  useSystemHome: boolean;
  configDir: string;
  status: "signed_in" | "signed_out" | "unknown";
  email?: string | null;
  plan?: string | null;
  quotas?: ClaudePoolQuotaBucket[];
}

export interface RawClaudePoolFile {
  cursor?: number;
  accounts?: RawClaudePoolAccount[];
  threads?: Record<string, { accountId?: string }>;
}

export function claudeKeychainService(configDir: string | null): string {
  if (configDir === null) return KEYCHAIN_SERVICE_PREFIX;
  const hash = createHash("sha256")
    .update(configDir.normalize("NFC"))
    .digest("hex")
    .slice(0, 8);
  return `${KEYCHAIN_SERVICE_PREFIX}-${hash}`;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function normalizeIso(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function parseAnthropicUsageToBuckets(payload: unknown): ClaudePoolQuotaBucket[] {
  if (!payload || typeof payload !== "object") return [];
  const raw = payload as Record<string, unknown>;
  const buckets: ClaudePoolQuotaBucket[] = [];

  const fiveHourObj =
    raw["five_hour"] && typeof raw["five_hour"] === "object"
      ? (raw["five_hour"] as Record<string, unknown>)
      : null;
  const sevenDayObj =
    raw["seven_day"] && typeof raw["seven_day"] === "object"
      ? (raw["seven_day"] as Record<string, unknown>)
      : null;

  const limits = Array.isArray(raw["limits"]) ? raw["limits"] : [];
  let sawSession = false;
  let sawWeekly = false;

  for (const entry of limits) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const kind = typeof item["kind"] === "string" ? item["kind"] : "";
    const rawPct =
      typeof item["percent"] === "number"
        ? item["percent"]
        : typeof item["percent_precise"] === "number"
          ? item["percent_precise"]
          : null;
    if (rawPct === null || !Number.isFinite(rawPct)) continue;
    const usedPct = clampPct(rawPct);
    const remainingPct = clampPct(100 - usedPct);
    const resetsAt = normalizeIso(item["resets_at"]);

    if (kind === "session") {
      sawSession = true;
      buckets.push({ group: "Claude", window: "5h", usedPct, remainingPct, resetsAt });
    } else if (kind === "weekly_all") {
      sawWeekly = true;
      buckets.push({ group: "Claude", window: "Weekly", usedPct, remainingPct, resetsAt });
    } else if (kind === "weekly_scoped") {
      const scope =
        item["scope"] && typeof item["scope"] === "object"
          ? (item["scope"] as Record<string, unknown>)
          : null;
      const model =
        scope?.["model"] && typeof scope["model"] === "object"
          ? (scope["model"] as Record<string, unknown>)
          : null;
      const modelName =
        typeof model?.["display_name"] === "string" ? model["display_name"].trim() : "";
      if (!modelName) continue;
      buckets.push({ group: modelName, window: "Weekly", usedPct, remainingPct, resetsAt });
    }
  }

  if (!sawSession && fiveHourObj && typeof fiveHourObj["utilization"] === "number") {
    const usedPct = clampPct(fiveHourObj["utilization"]);
    buckets.push({
      group: "Claude",
      window: "5h",
      usedPct,
      remainingPct: clampPct(100 - usedPct),
      resetsAt: normalizeIso(fiveHourObj["resets_at"]),
    });
  }
  if (!sawWeekly && sevenDayObj && typeof sevenDayObj["utilization"] === "number") {
    const usedPct = clampPct(sevenDayObj["utilization"]);
    buckets.push({
      group: "Claude",
      window: "Weekly",
      usedPct,
      remainingPct: clampPct(100 - usedPct),
      resetsAt: normalizeIso(sevenDayObj["resets_at"]),
    });
  }

  return buckets;
}

function resolveClaudeDisplayLabel(
  account: Pick<RawClaudePoolAccount, "id" | "label" | "email">,
  index: number,
): string {
  const email = (account.email || "").trim();
  if (email && email.includes("@")) return email;
  const raw = (account.label || "").trim();
  if (raw && !/основной аккаунт|main account/i.test(raw)) return raw;
  return `Account ${index + 1}`;
}

function bucketToWindow(bucket: ClaudePoolQuotaBucket, label: string): UsageWindow {
  const used =
    typeof bucket.usedPct === "number" && Number.isFinite(bucket.usedPct)
      ? clampPct(bucket.usedPct)
      : clampPct(100 - bucket.remainingPct);
  return {
    label,
    usedPercent: used,
    barPercent: used,
    resetsAt: bucket.resetsAt,
    cost: null,
  };
}

export function extractClaudeAccountWindows(
  quotas: readonly ClaudePoolQuotaBucket[],
  displayLabel: string,
): {
  fiveHour: UsageWindow | null;
  weekly: UsageWindow | null;
  scopedModel: UsageWindow | null;
} {
  const fiveHourBucket =
    quotas.find(
      (b) => b.group.toLowerCase() === "claude" && /5h|5-hour|five|session/i.test(b.window),
    ) ?? null;
  const weeklyBucket =
    quotas.find(
      (b) => b.group.toLowerCase() === "claude" && /week/i.test(b.window),
    ) ?? null;
  const scopedBucket =
    quotas.find(
      (b) => b.group.toLowerCase() !== "claude" && /week/i.test(b.window),
    ) ?? null;

  return {
    fiveHour: fiveHourBucket
      ? bucketToWindow(fiveHourBucket, `${displayLabel} · 5-hour limit`)
      : null,
    weekly: weeklyBucket
      ? bucketToWindow(weeklyBucket, `${displayLabel} · Weekly limit`)
      : null,
    scopedModel: scopedBucket
      ? bucketToWindow(scopedBucket, scopedBucket.group)
      : null,
  };
}

export function normalizeClaudePoolStateToUsage(
  raw: RawClaudePoolFile,
  liveQuotasById: ReadonlyMap<string, ClaudePoolQuotaBucket[]> = new Map(),
): { accounts: PooledAccountUsage[]; windows: UsageWindow[] } {
  const allAccounts = Array.isArray(raw.accounts) ? raw.accounts : [];
  const signedIn = allAccounts.filter((a) => a.status === "signed_in");
  if (signedIn.length === 0) return { accounts: [], windows: [] };

  const threadCounts = new Map<string, number>();
  for (const binding of Object.values(raw.threads ?? {})) {
    const accId = binding?.accountId;
    if (typeof accId === "string" && accId) {
      threadCounts.set(accId, (threadCounts.get(accId) ?? 0) + 1);
    }
  }

  const cursor =
    typeof raw.cursor === "number" && Number.isFinite(raw.cursor) ? raw.cursor : 0;
  let nextId: string | null = null;
  if (allAccounts.length > 0) {
    const start = ((cursor % allAccounts.length) + allAccounts.length) % allAccounts.length;
    for (let off = 0; off < allAccounts.length; off += 1) {
      const candidate = allAccounts[(start + off) % allAccounts.length]!;
      if (candidate.enabled && candidate.status === "signed_in") {
        nextId = candidate.id;
        break;
      }
    }
  }

  const accounts: PooledAccountUsage[] = [];
  const windows: UsageWindow[] = [];

  signedIn.forEach((acc, idx) => {
    const label = resolveClaudeDisplayLabel(acc, idx);
    const quotas = liveQuotasById.get(acc.id) ?? acc.quotas ?? [];
    const { fiveHour, weekly, scopedModel } = extractClaudeAccountWindows(quotas, label);

    accounts.push({
      id: acc.id,
      label,
      enabled: acc.enabled,
      isNextInRotation: acc.id === nextId,
      assignedThreads: threadCounts.get(acc.id) ?? 0,
      fiveHour,
      weekly,
      ...(scopedModel ? { extraTokens: scopedModel } : {}),
    });

    if (fiveHour) windows.push(fiveHour);
    if (weekly) windows.push(weekly);
  });

  return { accounts, windows };
}

export function buildPooledClaudeProvider(
  accounts: readonly PooledAccountUsage[],
  windows: readonly UsageWindow[],
): ProviderUsage {
  return {
    id: "claudeCode",
    name: "Claude Code",
    status: "ok",
    accountEmail: null,
    planLabel: accounts.length > 1 ? `${accounts.length} accounts` : null,
    message: null,
    windows: [...windows],
    accounts: [...accounts],
  };
}

async function readClaudeAccessToken(
  realHome: string,
  account: RawClaudePoolAccount,
): Promise<{ accessToken: string; expiresAt: number | null } | null> {
  const configDir = account.useSystemHome ? null : account.configDir;
  let raw: string | null = null;

  if (process.platform === "darwin") {
    const service = claudeKeychainService(configDir);
    try {
      const { stdout } = await execFileAsync(
        "/usr/bin/security",
        ["find-generic-password", "-a", os.userInfo().username, "-w", "-s", service],
        { timeout: 6000, encoding: "utf8" },
      );
      raw = stdout.trim();
    } catch {
      raw = null;
    }
  }

  if (!raw) {
    const dir = configDir ?? path.join(realHome, ".claude");
    const credPath = path.join(dir, ".credentials.json");
    try {
      if (existsSync(credPath)) {
        raw = readFileSync(credPath, "utf8").trim();
      }
    } catch {
      raw = null;
    }
  }

  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      claudeAiOauth?: { accessToken?: unknown; expiresAt?: unknown };
    };
    const token = parsed?.claudeAiOauth?.accessToken;
    if (typeof token !== "string" || !token.trim()) return null;
    const expiresAt =
      typeof parsed?.claudeAiOauth?.expiresAt === "number"
        ? parsed.claudeAiOauth.expiresAt
        : null;
    return { accessToken: token.trim(), expiresAt };
  } catch {
    return null;
  }
}

async function probeClaudeAccountLiveUsage(
  realHome: string,
  account: RawClaudePoolAccount,
): Promise<ClaudePoolQuotaBucket[] | null> {
  const tokenInfo = await readClaudeAccessToken(realHome, account);
  if (!tokenInfo) return null;
  if (tokenInfo.expiresAt !== null && tokenInfo.expiresAt <= Date.now() + 5_000) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(ANTHROPIC_USAGE_URL, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${tokenInfo.accessToken}`,
        "anthropic-beta": ANTHROPIC_OAUTH_BETA,
        "User-Agent": "bb-plugin-usage-tracker/0.3.4",
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as unknown;
    const buckets = parseAnthropicUsageToBuckets(payload);
    return buckets.length > 0 ? buckets : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let cachedClaudeHostResult: {
  at: number;
  value: {
    found: boolean;
    hostPlatform: string;
    accounts: PooledAccountUsage[];
    windows: UsageWindow[];
  };
} | null = null;

export async function readHostClaudePoolUsage(options?: {
  refresh?: boolean;
  homeDir?: string;
  poolDir?: string;
}): Promise<{
  found: boolean;
  hostPlatform: string;
  accounts: PooledAccountUsage[];
  windows: UsageWindow[];
}> {
  const now = Date.now();
  if (!options?.refresh && cachedClaudeHostResult && now - cachedClaudeHostResult.at < HOST_CACHE_TTL_MS) {
    return cachedClaudeHostResult.value;
  }

  const realHome = options?.homeDir ?? os.homedir();
  const poolDir =
    options?.poolDir ??
    (process.env["BB_CLAUDE_POOL_DIR"]?.trim() || path.join(realHome, ".claude-pool"));
  const poolPath = path.join(poolDir, "pool.json");

  if (!existsSync(poolPath)) {
    const empty = { found: false, hostPlatform: process.platform, accounts: [], windows: [] };
    cachedClaudeHostResult = { at: now, value: empty };
    return empty;
  }

  let raw: RawClaudePoolFile;
  try {
    raw = JSON.parse(readFileSync(poolPath, "utf8")) as RawClaudePoolFile;
  } catch {
    const empty = { found: false, hostPlatform: process.platform, accounts: [], windows: [] };
    cachedClaudeHostResult = { at: now, value: empty };
    return empty;
  }

  const signedIn = (raw.accounts ?? []).filter((a) => a.status === "signed_in");
  const liveQuotas = new Map<string, ClaudePoolQuotaBucket[]>();

  if (signedIn.length > 0) {
    await Promise.all(
      signedIn.map(async (acc) => {
        const buckets = await probeClaudeAccountLiveUsage(realHome, acc);
        if (buckets) liveQuotas.set(acc.id, buckets);
      }),
    );
  }

  const normalized = normalizeClaudePoolStateToUsage(raw, liveQuotas);
  const value = {
    found: normalized.accounts.length > 0,
    hostPlatform: process.platform,
    accounts: normalized.accounts,
    windows: normalized.windows,
  };
  cachedClaudeHostResult = { at: now, value };
  return value;
}
