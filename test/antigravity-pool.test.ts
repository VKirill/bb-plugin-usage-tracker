import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPooledAntigravityProvider,
  normalizePoolStateToUsage,
  parseAgyUsageTsv,
} from "../lib/antigravity-pool-probe.ts";
import {
  sidebarUsagePrimarySummary,
  sidebarUsageWindows,
} from "../lib/sidebar-usage.ts";

test("labels pooled accounts with emails and computes averaged 5h/weekly limits for overview", () => {
  const acc1Tsv = [
    "Gemini Models\tWeekly Limit Remaining\t92%\t2026-12-12T21:52:28Z",
    "Gemini Models\tFive Hour Limit Remaining\t94%\t2026-12-06T19:40:37Z",
    "Claude and GPT models\tWeekly Limit Remaining\t100%\t1970-01-01T00:00:00Z",
  ].join("\n");

  const acc2Tsv = [
    "Gemini Models\tWeekly Limit Remaining\t80%\t2026-12-13T00:00:00Z",
    "Gemini Models\tFive Hour Limit Remaining\t64%\t2026-12-06T22:00:00Z",
  ].join("\n");

  const liveMap = new Map([
    ["account-1", parseAgyUsageTsv(acc1Tsv)],
    ["account-2", parseAgyUsageTsv(acc2Tsv)],
  ]);
  const emailsMap = new Map([
    ["account-1", "kirill.vech1@gmail.com"],
    ["account-2", "kirill.vech@gmail.com"],
  ]);

  const { accounts, windows } = normalizePoolStateToUsage(
    {
      cursor: 1,
      accounts: [
        {
          id: "account-1",
          label: "Основной аккаунт (CLI)",
          enabled: true,
          useSystemHome: true,
          status: "signed_in",
        },
        {
          id: "account-2",
          label: "Ultra 2",
          enabled: true,
          useSystemHome: false,
          status: "signed_in",
        },
      ],
      threadAccounts: { thr_1: "account-1", thr_2: "account-2" },
    },
    liveMap,
    emailsMap,
  );

  assert.equal(accounts.length, 2);
  assert.equal(accounts[0]!.label, "kirill.vech1@gmail.com");
  assert.equal(accounts[0]!.isNextInRotation, false);
  assert.equal(accounts[0]!.fiveHour?.usedPercent, 6);
  assert.equal(accounts[0]!.weekly?.usedPercent, 8);

  assert.equal(accounts[1]!.label, "kirill.vech@gmail.com");
  assert.equal(accounts[1]!.isNextInRotation, true);
  assert.equal(accounts[1]!.fiveHour?.usedPercent, 36);
  assert.equal(accounts[1]!.weekly?.usedPercent, 20);

  const provider = buildPooledAntigravityProvider(accounts, windows);
  assert.equal(provider.name, "Antigravity");
  assert.equal(provider.accounts?.length, 2);

  // Overview uses averaged limits: (6 + 36) / 2 = 21% for 5h, (8 + 20) / 2 = 14% for weekly
  const averaged = sidebarUsageWindows(provider);
  assert.equal(averaged.fiveHour?.usedPercent, 21);
  assert.equal(averaged.weekly?.usedPercent, 14);
  assert.equal(sidebarUsagePrimarySummary(provider, "Five-hour"), "21%");
  assert.equal(sidebarUsagePrimarySummary(provider, "Weekly"), "14%");
});
