import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPooledMuseProvider,
  normalizeMusePoolUsage,
} from "../lib/muse-pool-probe.ts";
import {
  sidebarUsagePrimarySummary,
  sidebarUsageWindows,
} from "../lib/sidebar-usage.ts";
import { providerMark } from "../lib/provider-marks.ts";

test("normalizes Muse account pool with round-robin cursor, weekly average, and extra tokens", () => {
  const registry = {
    cursor: 2,
    accounts: [
      { id: "acc-1", label: "carriew270@mail.com", status: "signed_in" },
      { id: "acc-2", label: "john.arnold154@mail.com", status: "signed_out" },
      { id: "acc-3", label: "kennethc990@mail.com", status: "signed_in" },
      { id: "acc-4", label: "adam_osborne75@mail.com", status: "signed_in" },
    ],
  };

  const cliUsage = {
    accounts: [
      {
        id: "acc-1",
        label: "carriew270@mail.com",
        status: "signed_in",
        usage: {
          plan: "Muse Free",
          state: "METERED",
          percentUsed: 52,
          resetsAt: 1796650000,
          extraTokensTotal: 1_000_000_000,
          extraTokensBalance: 1_000_000_000,
          extraTokensLeftLabel: "0% used (1B tokens left)",
        },
      },
      {
        id: "acc-2",
        label: "john.arnold154@mail.com",
        status: "signed_out",
        usage: null,
      },
      {
        id: "acc-3",
        label: "kennethc990@mail.com",
        status: "signed_in",
        usage: {
          plan: "Muse Free",
          state: "METERED",
          percentUsed: 34,
          resetsAt: 1796708002,
          extraTokensTotal: 40_000_000,
          extraTokensBalance: 7_745_536,
          extraTokensLeftLabel: "81% used (193M tokens left)",
        },
      },
      {
        id: "acc-4",
        label: "adam_osborne75@mail.com",
        status: "signed_in",
        usage: {
          plan: "Muse Free",
          state: "METERED",
          percentUsed: 16,
          resetsAt: 1796919773,
          extraTokensTotal: 40_000_000,
          extraTokensBalance: 5_748_640,
          extraTokensLeftLabel: "86% used (143M tokens left)",
        },
      },
    ],
  };

  const { accounts, windows } = normalizeMusePoolUsage(
    registry,
    cliUsage,
    new Map([["acc-3", 4]]),
  );

  assert.equal(accounts.length, 3);
  assert.equal(accounts[0]!.label, "carriew270@mail.com");
  assert.equal(accounts[0]!.isNextInRotation, false);
  assert.equal(accounts[0]!.weekly?.usedPercent, 52);
  assert.equal(accounts[0]!.extraTokens?.usedPercent, 0);

  assert.equal(accounts[1]!.label, "kennethc990@mail.com");
  assert.equal(accounts[1]!.isNextInRotation, true);
  assert.equal(accounts[1]!.assignedThreads, 4);
  assert.equal(accounts[1]!.weekly?.usedPercent, 34);
  assert.equal(accounts[1]!.extraTokens?.usedPercent, 81);

  assert.equal(accounts[2]!.label, "adam_osborne75@mail.com");
  assert.equal(accounts[2]!.weekly?.usedPercent, 16);
  assert.equal(accounts[2]!.extraTokens?.usedPercent, 86);

  const provider = buildPooledMuseProvider(accounts, windows);
  assert.equal(provider.id, "muse");
  assert.equal(provider.name, "Muse");
  assert.equal(provider.planLabel, "3 accounts");

  // Average weekly: (52 + 34 + 16) / 3 = 34%
  const averaged = sidebarUsageWindows(provider);
  assert.equal(averaged.fiveHour, null);
  assert.equal(averaged.weekly?.usedPercent, 34);
  assert.equal(sidebarUsagePrimarySummary(provider, "Weekly"), "34%");
  // Five-hour compact setting cleanly falls back to weekly average
  assert.equal(sidebarUsagePrimarySummary(provider, "Five-hour"), "34%");

  const mark = providerMark("muse");
  assert.equal(mark.title, "Meta Muse");
  assert.ok(mark.path && mark.path.length > 10);
});
