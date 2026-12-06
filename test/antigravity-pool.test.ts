import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPooledAntigravityProvider,
  normalizePoolStateToUsage,
  parseAgyUsageTsv,
} from "../lib/antigravity-pool-probe.ts";

test("parses agy usage TSV and normalizes two pooled Ultra accounts with 5h and weekly quotas", () => {
  const acc1Tsv = [
    "Gemini Models\tWeekly Limit Remaining\t92%\t2026-12-12T21:52:28Z",
    "Gemini Models\tFive Hour Limit Remaining\t99%\t2026-12-06T19:40:37Z",
    "Claude and GPT models\tWeekly Limit Remaining\t100%\t1970-01-01T00:00:00Z",
  ].join("\n");

  const acc2Tsv = [
    "Gemini Models\tWeekly Limit Remaining\t80%\t2026-12-13T00:00:00Z",
    "Gemini Models\tFive Hour Limit Remaining\t65%\t2026-12-06T22:00:00Z",
  ].join("\n");

  const liveMap = new Map([
    ["account-1", parseAgyUsageTsv(acc1Tsv)],
    ["account-2", parseAgyUsageTsv(acc2Tsv)],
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
  );

  assert.equal(accounts.length, 2);
  assert.equal(accounts[0]!.label, "Ultra 1");
  assert.equal(accounts[0]!.isNextInRotation, false);
  assert.equal(accounts[0]!.fiveHour?.usedPercent, 1);
  assert.equal(accounts[0]!.weekly?.usedPercent, 8);

  assert.equal(accounts[1]!.label, "Ultra 2");
  assert.equal(accounts[1]!.isNextInRotation, true);
  assert.equal(accounts[1]!.fiveHour?.usedPercent, 35);
  assert.equal(accounts[1]!.weekly?.usedPercent, 20);

  const provider = buildPooledAntigravityProvider(accounts, windows);
  assert.equal(provider.name, "Antigravity Pool");
  assert.equal(provider.windows.length, 4);
  assert.equal(provider.accounts?.length, 2);
});
