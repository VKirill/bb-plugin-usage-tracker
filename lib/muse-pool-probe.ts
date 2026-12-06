import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PooledAccountUsage, ProviderUsage, UsageWindow } from "./usage.ts";

export interface RawMuseAccountEntry {
  id: string;
  label?: string;
  status?: "signed_in" | "signed_out" | "unknown" | string;
}

export interface RawMuseAccountsFile {
  cursor?: number;
  accounts?: RawMuseAccountEntry[];
}

export interface RawMuseUsageSnapshot {
  plan?: string | null;
  state?: string | null;
  percentUsed?: number | null;
  resetsAt?: number | string | null;
  extraTokensTotal?: number | null;
  extraTokensBalance?: number | null;
  extraTokensLeftLabel?: string | null;
}

export interface RawMuseCliUsageRow {
  id: string;
  label?: string;
  status?: string;
  usage?: RawMuseUsageSnapshot | null;
  error?: string | null;
}

export interface RawMuseCliUsageOutput {
  accounts?: RawMuseCliUsageRow[];
}

const EXEC_TIMEOUT_MS = 20_000;
const HOST_CACHE_TTL_MS = 3 * 60_000;

function normalizeResetIso(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const ms = value > 1e12 ? value : value * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
  }
  return null;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function resolveMuseDisplayLabel(
  account: Pick<RawMuseAccountEntry, "id" | "label">,
  index: number,
): string {
  const raw = (account.label ?? "").trim();
  if (raw) return raw;
  const id = (account.id ?? "").trim();
  return id || `Account ${index + 1}`;
}

export function extractMuseAccountWindows(
  usage: RawMuseUsageSnapshot | null | undefined,
  displayLabel: string,
): { weekly: UsageWindow | null; extraTokens: UsageWindow | null } {
  if (!usage) return { weekly: null, extraTokens: null };

  let weekly: UsageWindow | null = null;
  if (usage.state === "UNLIMITED") {
    weekly = {
      label: `${displayLabel} · Weekly limit`,
      usedPercent: 0,
      barPercent: 0,
      resetsAt: normalizeResetIso(usage.resetsAt),
      cost: null,
    };
  } else if (typeof usage.percentUsed === "number" && Number.isFinite(usage.percentUsed)) {
    const used = clampPct(usage.percentUsed);
    weekly = {
      label: `${displayLabel} · Weekly limit`,
      usedPercent: used,
      barPercent: used,
      resetsAt: normalizeResetIso(usage.resetsAt),
      cost: null,
    };
  }

  let extraTokens: UsageWindow | null = null;
  const total = usage.extraTokensTotal;
  const balance = usage.extraTokensBalance;
  if (
    typeof total === "number" &&
    Number.isFinite(total) &&
    total > 0 &&
    typeof balance === "number" &&
    Number.isFinite(balance)
  ) {
    const usedPct = Math.round(clampPct((1 - balance / total) * 100));
    const detail = (usage.extraTokensLeftLabel ?? "").trim();
    extraTokens = {
      label: detail || `${displayLabel} · Extra tokens`,
      usedPercent: usedPct,
      barPercent: usedPct,
      resetsAt: null,
      cost: null,
    };
  }

  return { weekly, extraTokens };
}

export function normalizeMusePoolUsage(
  registry: RawMuseAccountsFile,
  cliUsage: RawMuseCliUsageOutput | null,
  sessionAccountCounts: ReadonlyMap<string, number> = new Map(),
): { accounts: PooledAccountUsage[]; windows: UsageWindow[] } {
  const allAccounts = Array.isArray(registry.accounts) ? registry.accounts : [];
  const usageById = new Map<string, RawMuseCliUsageRow>();
  for (const row of cliUsage?.accounts ?? []) {
    if (row?.id) usageById.set(row.id, row);
  }

  // Prefer live CLI status when present, otherwise fall back to accounts.json status.
  const effectiveStatus = (acc: RawMuseAccountEntry): string =>
    usageById.get(acc.id)?.status ?? acc.status ?? "unknown";

  const signedIn = allAccounts.filter((acc) => effectiveStatus(acc) === "signed_in");
  if (signedIn.length === 0) return { accounts: [], windows: [] };

  const cursor =
    typeof registry.cursor === "number" && Number.isFinite(registry.cursor)
      ? Math.floor(registry.cursor)
      : 0;

  let nextId: string | null = null;
  if (allAccounts.length > 0) {
    const start = ((cursor % allAccounts.length) + allAccounts.length) % allAccounts.length;
    for (let off = 0; off < allAccounts.length; off++) {
      const candidate = allAccounts[(start + off) % allAccounts.length]!;
      if (effectiveStatus(candidate) === "signed_in") {
        nextId = candidate.id;
        break;
      }
    }
  }

  const accounts: PooledAccountUsage[] = [];
  const windows: UsageWindow[] = [];

  signedIn.forEach((acc, idx) => {
    const cliRow = usageById.get(acc.id);
    const label = resolveMuseDisplayLabel(
      { id: acc.id, label: cliRow?.label || acc.label },
      idx,
    );
    const { weekly, extraTokens } = extractMuseAccountWindows(cliRow?.usage, label);

    accounts.push({
      id: acc.id,
      label,
      enabled: true,
      isNextInRotation: acc.id === nextId,
      assignedThreads: sessionAccountCounts.get(acc.id) ?? 0,
      fiveHour: null,
      weekly,
      ...(extraTokens ? { extraTokens } : { extraTokens: null }),
    });

    if (weekly) windows.push(weekly);
  });

  return { accounts, windows };
}

export function buildPooledMuseProvider(
  accounts: readonly PooledAccountUsage[],
  windows: readonly UsageWindow[],
): ProviderUsage {
  return {
    id: "muse",
    name: "Muse",
    status: "ok",
    accountEmail: null,
    planLabel: accounts.length > 1 ? `${accounts.length} accounts` : null,
    message: null,
    windows: [...windows],
    accounts: [...accounts],
  };
}

export function buildMuseUnavailableProvider(message: string): ProviderUsage {
  return {
    id: "muse",
    name: "Muse",
    status: "not_installed",
    accountEmail: null,
    planLabel: null,
    message,
    windows: [],
  };
}

function findMuseBridgeScript(museHome: string, homeDir: string): string | null {
  const candidates = [
    path.join(museHome, "runtime", "current", "bin", "musebridge.mjs"),
    path.join(homeDir, "workspace", "getbb-service", "muse-ai-connector", "bin", "musebridge.mjs"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function readSessionCounts(museHome: string): Map<string, number> {
  const counts = new Map<string, number>();
  const sessionsPath = path.join(museHome, "sessions.json");
  if (!existsSync(sessionsPath)) return counts;
  try {
    const raw = JSON.parse(readFileSync(sessionsPath, "utf8")) as
      | Record<string, { accountId?: string | null }>
      | { sessions?: Record<string, { accountId?: string | null }> };
    const entries =
      raw && typeof raw === "object" && "sessions" in raw && raw.sessions
        ? Object.values(raw.sessions)
        : Object.values(raw ?? {});
    for (const entry of entries) {
      const accId = entry && typeof entry === "object" ? entry.accountId : null;
      if (typeof accId === "string" && accId) {
        counts.set(accId, (counts.get(accId) ?? 0) + 1);
      }
    }
  } catch {
    // ignore malformed sessions.json
  }
  return counts;
}

function probeMuseUsageCli(
  scriptPath: string,
  museHome: string,
): Promise<RawMuseCliUsageOutput | null> {
  return new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      MUSE_BRIDGE_HOME: museHome,
    };
    execFile(
      process.execPath,
      [scriptPath, "accounts", "usage", "--json"],
      { env, timeout: EXEC_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        try {
          const parsed = JSON.parse(String(stdout || "")) as RawMuseCliUsageOutput;
          resolve(parsed && typeof parsed === "object" ? parsed : null);
        } catch {
          resolve(null);
        }
      },
    );
  });
}

let cachedMuseHostResult: {
  at: number;
  value: {
    found: boolean;
    hostPlatform: string;
    accounts: PooledAccountUsage[];
    windows: UsageWindow[];
  };
} | null = null;

export async function readHostMusePoolUsage(options?: {
  refresh?: boolean;
  homeDir?: string;
  museHome?: string;
}): Promise<{
  found: boolean;
  hostPlatform: string;
  accounts: PooledAccountUsage[];
  windows: UsageWindow[];
}> {
  const now = Date.now();
  if (
    !options?.refresh &&
    cachedMuseHostResult &&
    now - cachedMuseHostResult.at < HOST_CACHE_TTL_MS
  ) {
    return cachedMuseHostResult.value;
  }

  const realHome = options?.homeDir ?? os.homedir();
  const museHome =
    options?.museHome ??
    (process.env.MUSE_BRIDGE_HOME?.trim() || path.join(realHome, ".muse-bridge"));
  const accountsPath = path.join(museHome, "accounts.json");

  if (!existsSync(accountsPath)) {
    const empty = { found: false, hostPlatform: process.platform, accounts: [], windows: [] };
    cachedMuseHostResult = { at: now, value: empty };
    return empty;
  }

  let registry: RawMuseAccountsFile;
  try {
    registry = JSON.parse(readFileSync(accountsPath, "utf8")) as RawMuseAccountsFile;
  } catch {
    const empty = { found: false, hostPlatform: process.platform, accounts: [], windows: [] };
    cachedMuseHostResult = { at: now, value: empty };
    return empty;
  }

  const scriptPath = findMuseBridgeScript(museHome, realHome);
  const cliUsage = scriptPath ? await probeMuseUsageCli(scriptPath, museHome) : null;
  const sessionCounts = readSessionCounts(museHome);
  const normalized = normalizeMusePoolUsage(registry, cliUsage, sessionCounts);

  const value = {
    found: normalized.accounts.length > 0,
    hostPlatform: process.platform,
    accounts: normalized.accounts,
    windows: normalized.windows,
  };
  cachedMuseHostResult = { at: now, value };
  return value;
}
