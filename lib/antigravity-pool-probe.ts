import { execFile, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import type { PooledAccountUsage, ProviderUsage, UsageWindow } from "./usage.ts";

export interface AgyPoolQuotaBucket {
  group: string;
  window: string;
  remainingPct: number;
  resetsAt: string | null;
}

export interface RawAgyPoolAccount {
  id: string;
  label: string;
  enabled: boolean;
  useSystemHome: boolean;
  status: "signed_in" | "signed_out" | "unknown";
  email?: string | null;
  quotas?: AgyPoolQuotaBucket[];
}

export interface RawAgyPoolFile {
  cursor?: number;
  accounts?: RawAgyPoolAccount[];
  threadAccounts?: Record<string, string>;
}

const poolCostSchema = z
  .object({
    usedUsdCents: z.number().finite(),
    limitUsdCents: z.number().finite(),
  })
  .strict();

const poolWindowSchema = z
  .object({
    label: z.string(),
    usedPercent: z.number().finite(),
    barPercent: z.number().finite().min(0).max(100),
    resetsAt: z.string().nullable(),
    cost: poolCostSchema.nullable(),
  })
  .strict();

export const pooledAccountUsageSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    enabled: z.boolean(),
    isNextInRotation: z.boolean(),
    assignedThreads: z.number().int().nonnegative(),
    fiveHour: poolWindowSchema.nullable(),
    weekly: poolWindowSchema.nullable(),
  })
  .strict();

export const usageTrackerHostContract = defineRpcContract({
  getAntigravityPoolUsage: {
    input: z.object({ refresh: z.boolean().optional() }).strict(),
    output: z
      .object({
        found: z.boolean(),
        hostPlatform: z.string(),
        accounts: z.array(pooledAccountUsageSchema),
        windows: z.array(poolWindowSchema),
      })
      .strict(),
    experimental_retryable: true,
  },
});

const EXEC_TIMEOUT_MS = 12_000;
const HOST_CACHE_TTL_MS = 3 * 60_000;

export function parseAgyUsageTsv(text: string): AgyPoolQuotaBucket[] {
  const buckets: AgyPoolQuotaBucket[] = [];
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = line.split("\t").map((c) => c.trim());
    if (cols.length < 3) continue;
    const pctMatch = cols[2]?.match(/(\d+)\s*%/);
    if (!pctMatch) continue;
    const pct = Math.max(0, Math.min(100, Number(pctMatch[1])));
    const rawReset = cols[3] ?? "";
    const resetsAt =
      rawReset && !rawReset.startsWith("1970-01-01") && Number.isFinite(Date.parse(rawReset))
        ? rawReset
        : null;
    buckets.push({
      group: cols[0] || "Gemini Models",
      window: cols[1] || "Limit",
      remainingPct: pct,
      resetsAt,
    });
  }
  return buckets;
}

export function shortAccountLabel(account: Pick<RawAgyPoolAccount, "id" | "label">, index: number): string {
  const raw = (account.label || "").trim();
  if (!raw || /основной аккаунт/i.test(raw)) {
    return `Ultra ${index + 1}`;
  }
  return raw;
}

function isFiveHourText(text: string): boolean {
  const lower = text.toLowerCase();
  return lower.includes("five") || lower.includes("5 hour") || lower.includes("5-hour");
}

function isWeeklyText(text: string): boolean {
  return text.toLowerCase().includes("week");
}

function bucketToWindow(bucket: AgyPoolQuotaBucket, label: string): UsageWindow {
  const used = Math.min(100, Math.max(0, 100 - bucket.remainingPct));
  return {
    label,
    usedPercent: used,
    barPercent: used,
    resetsAt: bucket.resetsAt,
    cost: null,
  };
}

export function extractAccountQuotaPair(
  quotas: readonly AgyPoolQuotaBucket[],
  displayLabel: string,
): { fiveHour: UsageWindow | null; weekly: UsageWindow | null } {
  // Prefer Gemini Models buckets; fall back to any group if Gemini isn't present.
  const gemini = quotas.filter((b) => /gemini/i.test(b.group));
  const source = gemini.length > 0 ? gemini : quotas;

  const fiveHourBucket = source.find((b) => isFiveHourText(b.window)) ?? null;
  const weeklyBucket = source.find((b) => isWeeklyText(b.window)) ?? null;

  return {
    fiveHour: fiveHourBucket ? bucketToWindow(fiveHourBucket, `${displayLabel} · 5-hour limit`) : null,
    weekly: weeklyBucket ? bucketToWindow(weeklyBucket, `${displayLabel} · Weekly limit`) : null,
  };
}

export function buildPooledAntigravityProvider(
  accounts: readonly PooledAccountUsage[],
  windows: readonly UsageWindow[],
): ProviderUsage {
  return {
    id: "antigravity",
    name: accounts.length > 1 ? "Antigravity Pool" : "Antigravity",
    status: "ok",
    accountEmail: null,
    planLabel: accounts.length > 1 ? `${accounts.length} Ultra accounts` : null,
    message: null,
    windows: [...windows],
    accounts: [...accounts],
  };
}

export function normalizePoolStateToUsage(
  raw: RawAgyPoolFile,
  liveQuotasById: ReadonlyMap<string, AgyPoolQuotaBucket[]>,
): { accounts: PooledAccountUsage[]; windows: UsageWindow[] } {
  const allAccounts = Array.isArray(raw.accounts) ? raw.accounts : [];
  const signedIn = allAccounts.filter((a) => a.status === "signed_in");
  if (signedIn.length === 0) return { accounts: [], windows: [] };

  const threadCounts = new Map<string, number>();
  for (const accId of Object.values(raw.threadAccounts ?? {})) {
    threadCounts.set(accId, (threadCounts.get(accId) ?? 0) + 1);
  }

  const cursor = typeof raw.cursor === "number" && Number.isFinite(raw.cursor) ? raw.cursor : 0;
  let nextId: string | null = null;
  if (allAccounts.length > 0) {
    const start = ((cursor % allAccounts.length) + allAccounts.length) % allAccounts.length;
    for (let off = 0; off < allAccounts.length; off++) {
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
    const label = shortAccountLabel(acc, idx);
    const quotas = liveQuotasById.get(acc.id) ?? acc.quotas ?? [];
    const { fiveHour, weekly } = extractAccountQuotaPair(quotas, label);

    accounts.push({
      id: acc.id,
      label,
      enabled: acc.enabled,
      isNextInRotation: acc.id === nextId,
      assignedThreads: threadCounts.get(acc.id) ?? 0,
      fiveHour,
      weekly,
    });

    if (fiveHour) windows.push(fiveHour);
    if (weekly) windows.push(weekly);
  });

  return { accounts, windows };
}

function findAgyBinary(homeDir: string): string | null {
  const exe = process.platform === "win32" ? "agy.exe" : "agy";
  const dirs = [
    path.join(homeDir, ".local", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    ...(process.env.PATH ?? "").split(path.delimiter).filter(Boolean),
  ];
  for (const dir of dirs) {
    const candidate = path.join(dir, exe);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function unlockSlotKeychain(slotHome: string): void {
  if (process.platform !== "darwin") return;
  const kcPath = path.join(slotHome, "Library", "Keychains", "login.keychain-db");
  if (!existsSync(kcPath)) return;
  try {
    execFileSync("/usr/bin/security", ["unlock-keychain", "-p", "", kcPath], {
      env: { ...process.env, HOME: slotHome },
      stdio: "ignore",
    });
  } catch {}
}

function probeAccountLiveUsage(
  agyBin: string,
  poolDir: string,
  realHome: string,
  account: RawAgyPoolAccount,
): Promise<AgyPoolQuotaBucket[] | null> {
  const slotHome = account.useSystemHome
    ? realHome
    : path.join(poolDir, "accounts", account.id, "home");

  if (!account.useSystemHome) {
    unlockSlotKeychain(slotHome);
  }

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: slotHome,
    GEMINI_HOME: path.join(realHome, ".gemini"),
  };
  if (!account.useSystemHome && process.platform !== "darwin") {
    env.XDG_CONFIG_HOME = path.join(slotHome, ".config");
    env.XDG_DATA_HOME = path.join(slotHome, ".local", "share");
  }

  return new Promise((resolve) => {
    execFile(agyBin, ["usage"], { env, timeout: EXEC_TIMEOUT_MS }, (err, stdout) => {
      if (err) {
        resolve(null);
        return;
      }
      const parsed = parseAgyUsageTsv(String(stdout || ""));
      resolve(parsed.length > 0 ? parsed : null);
    });
  });
}

let cachedHostResult: {
  at: number;
  value: {
    found: boolean;
    hostPlatform: string;
    accounts: PooledAccountUsage[];
    windows: UsageWindow[];
  };
} | null = null;

export async function readHostAntigravityPoolUsage(options?: {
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
  if (!options?.refresh && cachedHostResult && now - cachedHostResult.at < HOST_CACHE_TTL_MS) {
    return cachedHostResult.value;
  }

  const realHome = options?.homeDir ?? os.homedir();
  const poolDir = options?.poolDir ?? (process.env.BB_AGY_POOL_DIR?.trim() || path.join(realHome, ".agy-pool"));
  const poolPath = path.join(poolDir, "pool.json");

  if (!existsSync(poolPath)) {
    const empty = { found: false, hostPlatform: process.platform, accounts: [], windows: [] };
    cachedHostResult = { at: now, value: empty };
    return empty;
  }

  let raw: RawAgyPoolFile;
  try {
    raw = JSON.parse(readFileSync(poolPath, "utf8")) as RawAgyPoolFile;
  } catch {
    const empty = { found: false, hostPlatform: process.platform, accounts: [], windows: [] };
    cachedHostResult = { at: now, value: empty };
    return empty;
  }

  const agyBin = findAgyBinary(realHome);
  const signedIn = (raw.accounts ?? []).filter((a) => a.status === "signed_in");
  const liveQuotas = new Map<string, AgyPoolQuotaBucket[]>();

  if (agyBin && signedIn.length > 0) {
    await Promise.all(
      signedIn.map(async (acc) => {
        const buckets = await probeAccountLiveUsage(agyBin, poolDir, realHome, acc);
        if (buckets) liveQuotas.set(acc.id, buckets);
      }),
    );
  }

  const normalized = normalizePoolStateToUsage(raw, liveQuotas);
  const value = {
    found: normalized.accounts.length > 0,
    hostPlatform: process.platform,
    accounts: normalized.accounts,
    windows: normalized.windows,
  };
  cachedHostResult = { at: now, value };
  return value;
}
