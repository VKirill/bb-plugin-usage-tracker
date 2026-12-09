import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPooledClaudeProvider,
  claudeKeychainService,
  normalizeClaudePoolStateToUsage,
  parseAnthropicUsageToBuckets,
} from "../lib/claude-pool-probe.ts";
import { sidebarUsageWindows } from "../lib/sidebar-usage.ts";

test("normalizes pooled Claude Code accounts with emails, next badge, weekly average, and scoped model", () => {
  const raw = {
    cursor: 1,
    accounts: [
      {
        id: "account-1",
        label: "Main account (CLI)",
        enabled: true,
        useSystemHome: true,
        configDir: "/Users/test/.claude",
        status: "signed_in" as const,
        email: "one@example.com",
        quotas: [
          { group: "Claude", window: "Weekly", usedPct: 33, remainingPct: 67, resetsAt: "2026-12-13T03:00:00.000Z" },
          { group: "Fable", window: "Weekly", usedPct: 17, remainingPct: 83, resetsAt: "2026-12-13T03:00:00.000Z" },
        ],
      },
      {
        id: "account-2",
        label: "Claude Max #2",
        enabled: true,
        useSystemHome: false,
        configDir: "/Users/test/.claude-pool/accounts/account-2",
        status: "signed_in" as const,
        email: "two@example.com",
        quotas: [
          { group: "Claude", window: "Weekly", usedPct: 0, remainingPct: 100, resetsAt: "2026-12-12T02:00:00.000Z" },
          { group: "Fable", window: "Weekly", usedPct: 0, remainingPct: 100, resetsAt: "2026-12-12T02:00:00.000Z" },
        ],
      },
    ],
    threads: {
      thr_a: { accountId: "account-1" },
      thr_b: { accountId: "account-2" },
    },
  };

  const normalized = normalizeClaudePoolStateToUsage(raw);
  assert.equal(normalized.accounts.length, 2);
  assert.equal(normalized.accounts[0]?.label, "one@example.com");
  assert.equal(normalized.accounts[0]?.isNextInRotation, false);
  assert.equal(normalized.accounts[0]?.weekly?.usedPercent, 33);
  assert.equal(normalized.accounts[0]?.extraTokens?.label, "Fable");
  assert.equal(normalized.accounts[0]?.extraTokens?.usedPercent, 17);
  assert.equal(normalized.accounts[1]?.label, "two@example.com");
  assert.equal(normalized.accounts[1]?.isNextInRotation, true);
  assert.equal(normalized.accounts[1]?.weekly?.usedPercent, 0);

  const provider = buildPooledClaudeProvider(normalized.accounts, normalized.windows);
  assert.equal(provider.id, "claudeCode");
  assert.equal(provider.planLabel, "2 accounts");

  const avg = sidebarUsageWindows(provider);
  assert.equal(avg.fiveHour, null);
  assert.equal(avg.weekly?.usedPercent, 16.5);
  assert.equal(avg.weekly?.resetsAt, "2026-12-12T02:00:00.000Z");
});

test("parseAnthropicUsageToBuckets parses limits[] and computes keychain service name", () => {
  assert.equal(claudeKeychainService(null), "Claude Code-credentials");
  assert.match(
    claudeKeychainService("/Users/test/.claude-pool/accounts/account-2"),
    /^Claude Code-credentials-[0-9a-f]{8}$/,
  );

  const buckets = parseAnthropicUsageToBuckets({
    limits: [
      { kind: "session", percent: 12, resets_at: "2026-12-09T17:00:00Z" },
      { kind: "weekly_all", percent: 45, resets_at: "2026-12-13T03:00:00Z" },
      { kind: "weekly_scoped", percent: 20, resets_at: "2026-12-13T03:00:00Z", scope: { model: { display_name: "Fable" } } },
    ],
  });
  assert.equal(buckets.length, 3);
  assert.equal(buckets[0]?.window, "5h");
  assert.equal(buckets[0]?.usedPct, 12);
  assert.equal(buckets[1]?.window, "Weekly");
  assert.equal(buckets[2]?.group, "Fable");
});
