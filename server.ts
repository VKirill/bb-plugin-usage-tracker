import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import {
  consumeCodexRateLimitResetCredit,
  readCodexResetCredits,
} from "./lib/codex-reset-credits.ts";
import { loadUsageSnapshot } from "./lib/load-usage.ts";
import { getCachedAntigravityUsage } from "./lib/antigravity-probe.ts";
import {
  buildPooledAntigravityProvider,
  pooledAccountUsageSchema,
  usageTrackerHostContract,
} from "./lib/antigravity-pool-probe.ts";
import { buildPooledClaudeProvider } from "./lib/claude-pool-probe.ts";
import { getCachedGlmUsage } from "./lib/glm-probe.ts";
import {
  buildMuseUnavailableProvider,
  buildPooledMuseProvider,
} from "./lib/muse-pool-probe.ts";
import {
  createResetActionGate,
  type ResetPrepareResult,
} from "./lib/reset-action-gate.ts";
import {
  PROVIDER_IDS,
  withCodexResetCredits,
} from "./lib/usage.ts";
import {
  COMPACT_LIMIT_OPTIONS,
  DISPLAY_MODE_OPTIONS,
  enabledSidebarProviderIds,
  normalizeCompactLimitOption,
  normalizeDisplayModeOption,
  SIDEBAR_PROVIDER_IDS,
} from "./lib/preferences.ts";

const costSchema = z
  .object({
    usedUsdCents: z.number().finite(),
    limitUsdCents: z.number().finite(),
  })
  .strict();

const resetCreditsSchema = z
  .object({
    availableCount: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER),
  })
  .strict();

const usageWindowSchema = z
  .object({
    label: z.string(),
    usedPercent: z.number().finite(),
    barPercent: z.number().finite().min(0).max(100),
    resetsAt: z.string().nullable(),
    cost: costSchema.nullable(),
  })
  .strict();

const providerSchema = z
  .object({
    id: z.enum(PROVIDER_IDS),
    name: z.string(),
    status: z.enum([
      "ok",
      "not_installed",
      "unauthenticated",
      "expired",
      "error",
    ]),
    accountEmail: z.string().nullable(),
    planLabel: z.string().nullable(),
    message: z.string().nullable(),
    windows: z.array(usageWindowSchema),
    resetCredits: resetCreditsSchema.nullable().optional(),
    accounts: z.array(pooledAccountUsageSchema).optional(),
  })
  .strict();

const resetPrepareResultSchema: z.ZodType<ResetPrepareResult> = z.union([
  z
    .object({
      outcome: z.literal("ready"),
      confirmationToken: z.string().min(1),
      expiresAtMs: z.number().int().nonnegative(),
      availableCount: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      outcome: z.enum(["unavailable", "no-credit"]),
      message: z.string().min(1),
    })
    .strict(),
]);

const resetConsumptionOutcomeSchema = z.enum([
  "reset",
  "nothingToReset",
  "noCredit",
  "alreadyRedeemed",
  "confirmation-invalid",
  "confirmation-expired",
]);

export const usageRpcContract = defineRpcContract({
  getPreferences: {
    input: z.null(),
    output: z
      .object({
        enabledProviderIds: z.array(z.enum(SIDEBAR_PROVIDER_IDS)),
        compactLimit: z.enum(COMPACT_LIMIT_OPTIONS),
        displayMode: z.enum(DISPLAY_MODE_OPTIONS),
      })
      .strict(),
  },
  getUsage: {
    input: z
      .object({
        threadId: z.string().trim().min(1).nullable(),
        refresh: z.boolean().optional(),
      })
      .strict(),
    output: z
      .object({
        fetchedAt: z.string(),
        host: z
          .object({
            id: z.string().nullable(),
            name: z.string().nullable(),
          })
          .strict(),
        providers: z.array(providerSchema),
      })
      .strict(),
  },
  prepareReset: {
    input: z.null(),
    output: resetPrepareResultSchema,
  },
  consumeReset: {
    input: z
      .object({
        confirmationToken: z.string().trim().min(1).max(128),
      })
      .strict(),
    output: z
      .object({ outcome: resetConsumptionOutcomeSchema })
      .strict(),
  },
});

export default function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    enableClaudeCode: {
      type: "boolean",
      label: "Enable Claude Code",
      description: "Show Claude Code usage in the sidebar footer.",
      default: true,
    },
    enableCodex: {
      type: "boolean",
      label: "Enable Codex",
      description: "Show Codex usage in the sidebar footer.",
      default: true,
    },
    enableCursor: {
      type: "boolean",
      label: "Enable Cursor",
      description: "Show Cursor usage in the sidebar footer.",
      default: true,
    },
    enableGrok: {
      type: "boolean",
      label: "Enable Grok",
      description: "Show Grok usage in the sidebar footer.",
      default: false,
    },
    enableOpenCode: {
      type: "boolean",
      label: "Enable OpenCode",
      description: "Show OpenCode usage in the sidebar footer.",
      default: true,
    },
    enableAntigravity: {
      type: "boolean",
      label: "Enable Antigravity",
      description: "Show Google Antigravity usage in the sidebar footer.",
      default: true,
    },
    enableMuse: {
      type: "boolean",
      label: "Enable Muse",
      description: "Show Meta Muse account pool usage in the sidebar footer.",
      default: true,
    },
    enableGlm: {
      type: "boolean",
      label: "Enable GLM",
      description:
        "Show GLM Coding Plan usage and tier in the sidebar footer (uses the zai-coding-plan key from opencode auth).",
      default: true,
    },
    compactLimit: {
      type: "select",
      label: "Compact limit",
      description: "Choose which limit the compact percentage and bar show.",
      options: [...COMPACT_LIMIT_OPTIONS],
      default: "Weekly",
    },
    displayMode: {
      type: "select",
      label: "Percentage display",
      description:
        "Show remaining quota (e.g. 18% left) or used quota (e.g. 82% used).",
      options: [...DISPLAY_MODE_OPTIONS],
      default: "Remaining",
    },
  });

  const resetGate = createResetActionGate(
    consumeCodexRateLimitResetCredit,
  );
  const hostClient = bb.hosts.experimental_client({
    contract: usageTrackerHostContract,
  });

  let lastKnownCodexResetCount: number | null = null;

  async function loadAntigravityUsage(refresh: boolean) {
    try {
      const hosts = await bb.sdk.hosts.list();
      const connected = hosts.filter((h) => h.status === "connected");
      const results = await Promise.all(
        connected.map(async (h) => {
          try {
            const timeout = new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 6000),
            );
            const res = await Promise.race([
              hostClient.call(
                "getAntigravityPoolUsage",
                { ...(refresh ? { refresh: true } : {}) },
                { hostId: h.id },
              ),
              timeout,
            ]);
            return res && res.found && res.accounts.length > 0 ? res : null;
          } catch {
            return null;
          }
        }),
      );
      const valid = results.filter((r): r is NonNullable<typeof r> => r !== null);
      if (valid.length > 0) {
        valid.sort((a, b) => {
          if (b.accounts.length !== a.accounts.length) {
            return b.accounts.length - a.accounts.length;
          }
          const aHasBoth = a.accounts.some((acc) => acc.fiveHour !== null && acc.weekly !== null) ? 1 : 0;
          const bHasBoth = b.accounts.some((acc) => acc.fiveHour !== null && acc.weekly !== null) ? 1 : 0;
          if (bHasBoth !== aHasBoth) return bHasBoth - aHasBoth;
          return (b.hostPlatform === "darwin" ? 1 : 0) - (a.hostPlatform === "darwin" ? 1 : 0);
        });
        const best = valid[0]!;
        return buildPooledAntigravityProvider(best.accounts, best.windows);
      }
    } catch {
      // Fall back to local single-account agy probe below.
    }
    return getCachedAntigravityUsage();
  }

  async function loadClaudePoolUsage(refresh: boolean) {
    try {
      const hosts = await bb.sdk.hosts.list();
      const connected = hosts.filter((h) => h.status === "connected");
      const results = await Promise.all(
        connected.map(async (h) => {
          try {
            const timeout = new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 8000),
            );
            const res = await Promise.race([
              hostClient.call(
                "getClaudePoolUsage",
                { ...(refresh ? { refresh: true } : {}) },
                { hostId: h.id },
              ),
              timeout,
            ]);
            return res && res.found && res.accounts.length > 0 ? res : null;
          } catch {
            return null;
          }
        }),
      );
      const valid = results.filter((r): r is NonNullable<typeof r> => r !== null);
      if (valid.length > 0) {
        valid.sort((a, b) => {
          if (b.accounts.length !== a.accounts.length) {
            return b.accounts.length - a.accounts.length;
          }
          const aWithQuota = a.accounts.filter((acc) => acc.weekly !== null || acc.fiveHour !== null).length;
          const bWithQuota = b.accounts.filter((acc) => acc.weekly !== null || acc.fiveHour !== null).length;
          if (bWithQuota !== aWithQuota) return bWithQuota - aWithQuota;
          return (b.hostPlatform === "darwin" ? 1 : 0) - (a.hostPlatform === "darwin" ? 1 : 0);
        });
        const best = valid[0]!;
        if (best.accounts.length >= 2) {
          return buildPooledClaudeProvider(best.accounts, best.windows);
        }
      }
    } catch {
      // Fall back to BB's built-in single-account Claude Code usage.
    }
    return null;
  }

  async function loadMuseUsage(refresh: boolean) {
    try {
      const hosts = await bb.sdk.hosts.list();
      const connected = hosts.filter((h) => h.status === "connected");
      const results = await Promise.all(
        connected.map(async (h) => {
          try {
            const timeout = new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 15_000),
            );
            const res = await Promise.race([
              hostClient.call(
                "getMusePoolUsage",
                { ...(refresh ? { refresh: true } : {}) },
                { hostId: h.id },
              ),
              timeout,
            ]);
            return res && res.found && res.accounts.length > 0 ? res : null;
          } catch {
            return null;
          }
        }),
      );
      const valid = results.filter((r): r is NonNullable<typeof r> => r !== null);
      if (valid.length > 0) {
        valid.sort((a, b) => {
          if (b.accounts.length !== a.accounts.length) {
            return b.accounts.length - a.accounts.length;
          }
          const aWithQuota = a.accounts.filter((acc) => acc.weekly !== null).length;
          const bWithQuota = b.accounts.filter((acc) => acc.weekly !== null).length;
          if (bWithQuota !== aWithQuota) return bWithQuota - aWithQuota;
          return (b.hostPlatform === "darwin" ? 1 : 0) - (a.hostPlatform === "darwin" ? 1 : 0);
        });
        const best = valid[0]!;
        return buildPooledMuseProvider(best.accounts, best.windows);
      }
    } catch {
      // Fall through to unavailable placeholder below.
    }
    return buildMuseUnavailableProvider("No signed-in Muse accounts found on connected hosts.");
  }

  bb.rpc.register(usageRpcContract, {
    async getPreferences() {
      const preferences = await settings.get();
      return {
        enabledProviderIds: enabledSidebarProviderIds(preferences),
        compactLimit: normalizeCompactLimitOption(preferences.compactLimit),
        displayMode: normalizeDisplayModeOption(preferences.displayMode),
      };
    },
    async getUsage({ threadId, refresh }) {
      const [snapshot, preferences] = await Promise.all([
        loadUsageSnapshot(bb.sdk, threadId),
        settings.get(),
      ]);
      const withoutProbed = snapshot.providers.filter(
        (provider) =>
          provider.id !== "antigravity" &&
          provider.id !== "muse" &&
          provider.id !== "glm",
      );
      const [claudePoolProvider, antigravityProvider, museProvider] = await Promise.all([
        preferences.enableClaudeCode
          ? loadClaudePoolUsage(Boolean(refresh))
          : Promise.resolve(null),
        preferences.enableAntigravity
          ? loadAntigravityUsage(Boolean(refresh))
          : Promise.resolve(null),
        preferences.enableMuse
          ? loadMuseUsage(Boolean(refresh))
          : Promise.resolve(null),
      ]);
      const baseProviders = claudePoolProvider
        ? withoutProbed.map((p) => (p.id === "claudeCode" ? claudePoolProvider : p))
        : withoutProbed;
      const hasClaudeInBase = baseProviders.some((p) => p.id === "claudeCode");
      const providers = [
        ...baseProviders,
        ...(claudePoolProvider && !hasClaudeInBase ? [claudePoolProvider] : []),
        ...(antigravityProvider ? [antigravityProvider] : []),
        ...(museProvider ? [museProvider] : []),
        ...(preferences.enableGlm ? [getCachedGlmUsage()] : []),
      ];
      const codexIsAvailable = snapshot.providers.some(
        (provider) => provider.id === "codex" && provider.status === "ok",
      );
      if (codexIsAvailable) {
        try {
          lastKnownCodexResetCount = await readCodexResetCredits();
        } catch {
          bb.log.warn("Codex usage reset availability could not be loaded.");
        }
      } else {
        lastKnownCodexResetCount = null;
      }
      resetGate.setAvailableCount(lastKnownCodexResetCount);
      return withCodexResetCredits({ ...snapshot, providers }, lastKnownCodexResetCount);
    },
    prepareReset(): ResetPrepareResult {
      return resetGate.prepare();
    },
    async consumeReset({ confirmationToken }) {
      return {
        outcome: await resetGate.consume(confirmationToken),
      };
    },
  });
}
