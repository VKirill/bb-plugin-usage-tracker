import {
  formatUsedPercent,
  type ProviderUsage,
  type UsageWindow,
} from "./usage.ts";
import type { CompactLimitOption, DisplayModeOption } from "./preferences.ts";

export interface SidebarUsageWindows {
  fiveHour: UsageWindow | null;
  weekly: UsageWindow | null;
}

export interface SidebarUsageDetailRow {
  label: string;
  window: UsageWindow | null;
}

export type SidebarUsagePrimaryFallback =
  | "none"
  | "current-alternative"
  | "last-known"
  | "unavailable";

export interface SidebarUsagePrimarySelection {
  window: UsageWindow | null;
  actualKind: CompactLimitOption | null;
  fallback: SidebarUsagePrimaryFallback;
}

export interface SidebarUsageOverviewItem {
  provider: ProviderUsage;
  selection: SidebarUsagePrimarySelection;
}

export function highestSidebarUsagePrimary(
  items: readonly SidebarUsageOverviewItem[],
): SidebarUsageOverviewItem | null {
  let highest: SidebarUsageOverviewItem | null = null;
  for (const item of items) {
    if (item.selection.window === null) continue;
    if (
      highest === null ||
      item.selection.window.usedPercent >
        (highest.selection.window?.usedPercent ?? Number.NEGATIVE_INFINITY)
    ) {
      highest = item;
    }
  }
  return highest;
}

function isFiveHourLabel(label: string): boolean {
  const normalized = label.toLowerCase();
  return (
    normalized.includes("five") ||
    normalized.includes("5 hour") ||
    normalized.includes("5-hour") ||
    normalized.includes("current session")
  );
}

function isWeeklyLabel(label: string): boolean {
  const normalized = label.toLowerCase();
  return (
    normalized.includes("week") ||
    normalized.includes("seven day") ||
    normalized.includes("7 day") ||
    normalized.includes("7-day")
  );
}

function isCodexProWithoutFiveHourLimit(
  provider: ProviderUsage,
  windows: SidebarUsageWindows,
): boolean {
  return (
    provider.id === "codex" &&
    provider.status === "ok" &&
    windows.fiveHour === null &&
    provider.planLabel !== null &&
    /\bpro(?:lite)?\b/iu.test(provider.planLabel)
  );
}

function averagePooledWindow(
  windows: readonly (UsageWindow | null)[],
  label: string,
): UsageWindow | null {
  const valid = windows.filter((w): w is UsageWindow => w !== null);
  if (valid.length === 0) return null;
  const avg = valid.reduce((sum, w) => sum + w.usedPercent, 0) / valid.length;
  const clamped = Math.min(100, Math.max(0, avg));
  const earliestReset =
    valid
      .map((w) => w.resetsAt)
      .filter((r): r is string => typeof r === "string" && r.length > 0)
      .sort()[0] ?? null;
  return {
    label,
    usedPercent: clamped,
    barPercent: clamped,
    resetsAt: earliestReset,
    cost: null,
  };
}

export function sidebarUsageWindows(
  provider: ProviderUsage,
): SidebarUsageWindows {
  if (Array.isArray(provider.accounts) && provider.accounts.length > 0) {
    return {
      fiveHour: averagePooledWindow(
        provider.accounts.map((a) => a.fiveHour),
        "5-hour average",
      ),
      weekly: averagePooledWindow(
        provider.accounts.map((a) => a.weekly),
        "Weekly average",
      ),
    };
  }
  if (provider.id === "cursor") {
    const planWindow =
      provider.windows.find((window) =>
        window.label.toLowerCase().includes("plan"),
      ) ??
      provider.windows[0] ??
      null;
    return {
      fiveHour: null,
      weekly: planWindow,
    };
  }
  const matching = (predicate: (label: string) => boolean) => {
    const candidates = provider.windows.filter((window) => predicate(window.label));
    return (provider.id === "antigravity"
      ? [...candidates].sort((a, b) => b.usedPercent - a.usedPercent)
      : candidates)[0] ?? null;
  };
  return {
    fiveHour: matching((label) => isFiveHourLabel(label)),
    weekly: matching((label) => isWeeklyLabel(label)),
  };
}

export function sidebarUsageDetailRows(
  provider: ProviderUsage,
): SidebarUsageDetailRow[] {
  if (
    provider.id === "antigravity" ||
    provider.id === "muse" ||
    provider.id === "cursor"
  ) {
    return provider.windows.map((window) => ({ label: window.label, window }));
  }
  const pair = sidebarUsageWindows(provider);
  const selected = new Set<UsageWindow>();
  if (pair.fiveHour !== null) selected.add(pair.fiveHour);
  if (pair.weekly !== null) selected.add(pair.weekly);

  return [
    ...(isCodexProWithoutFiveHourLimit(provider, pair)
      ? []
      : [{ label: "5-hour limit", window: pair.fiveHour }]),
    { label: "Weekly limit", window: pair.weekly },
    ...provider.windows
      .filter((window) => !selected.has(window))
      .map((window) => ({ label: window.label, window })),
  ];
}

export function sidebarUsageSummary(provider: ProviderUsage): string {
  if (provider.id === "cursor") {
    const planWindow =
      provider.windows.find((window) =>
        window.label.toLowerCase().includes("plan"),
      ) ??
      provider.windows[0] ??
      null;
    const planValue =
      planWindow === null ? "—" : formatUsedPercent(planWindow.usedPercent);
    return `${planValue}% plan`;
  }
  const { fiveHour, weekly } = sidebarUsageWindows(provider);
  const fiveHourValue =
    fiveHour === null ? "—" : formatUsedPercent(fiveHour.usedPercent);
  const weeklyValue =
    weekly === null ? "—" : formatUsedPercent(weekly.usedPercent);
  return `${fiveHourValue}% 5h · ${weeklyValue}% wk`;
}

function windowForKind(
  windows: SidebarUsageWindows,
  kind: CompactLimitOption,
): UsageWindow | null {
  return kind === "Weekly" ? windows.weekly : windows.fiveHour;
}

function alternateKind(kind: CompactLimitOption): CompactLimitOption {
  return kind === "Weekly" ? "Five-hour" : "Weekly";
}

export function selectSidebarUsagePrimary(
  currentProvider: ProviderUsage | undefined,
  lastKnownProvider: ProviderUsage | undefined,
  compactLimit: CompactLimitOption,
): SidebarUsagePrimarySelection {
  const alternative = alternateKind(compactLimit);

  if (currentProvider !== undefined) {
    const currentWindows = sidebarUsageWindows(currentProvider);
    const preferredWindow = windowForKind(currentWindows, compactLimit);
    if (preferredWindow !== null) {
      return {
        window: preferredWindow,
        actualKind: compactLimit,
        fallback: "none",
      };
    }

    const alternativeWindow = windowForKind(currentWindows, alternative);
    if (alternativeWindow !== null) {
      return {
        window: alternativeWindow,
        actualKind: alternative,
        fallback: "current-alternative",
      };
    }
  }

  if (lastKnownProvider !== undefined) {
    const lastKnownWindows = sidebarUsageWindows(lastKnownProvider);
    const preferredWindow = windowForKind(lastKnownWindows, compactLimit);
    if (preferredWindow !== null) {
      return {
        window: preferredWindow,
        actualKind: compactLimit,
        fallback: "last-known",
      };
    }

    const alternativeWindow = windowForKind(lastKnownWindows, alternative);
    if (alternativeWindow !== null) {
      return {
        window: alternativeWindow,
        actualKind: alternative,
        fallback: "last-known",
      };
    }
  }

  return { window: null, actualKind: null, fallback: "unavailable" };
}

export function displayedWindowPercent(
  window: Pick<UsageWindow, "usedPercent">,
  displayMode: DisplayModeOption = "Used",
): number {
  if (displayMode === "Remaining") {
    return Math.min(100, Math.max(0, 100 - window.usedPercent));
  }
  return window.usedPercent;
}

export function displayedBarPercent(
  window: Pick<UsageWindow, "barPercent">,
  displayMode: DisplayModeOption = "Used",
): number {
  if (displayMode === "Remaining") {
    return Math.min(100, Math.max(0, 100 - window.barPercent));
  }
  return window.barPercent;
}

export function sidebarUsagePrimarySelectionSummary(
  selection: SidebarUsagePrimarySelection,
  displayMode: DisplayModeOption = "Used",
): string {
  return selection.window === null
    ? "—%"
    : `${formatUsedPercent(displayedWindowPercent(selection.window, displayMode))}%`;
}

export function sidebarUsagePrimaryAccessibleText(
  providerName: string,
  compactLimit: CompactLimitOption,
  selection: SidebarUsagePrimarySelection,
  expanded = false,
  displayMode: DisplayModeOption = "Used",
): string {
  const prefix = `${providerName} compact usage: ${compactLimit} configured`;
  const action = `${expanded ? "Close" : "Open"} ${providerName} usage details.`;
  if (selection.window === null || selection.actualKind === null) {
    return `${prefix}; no usage window is available. ${action}`;
  }

  const modeSuffix = displayMode === "Remaining" ? " left" : "";
  const actual = `${selection.actualKind} ${sidebarUsagePrimarySelectionSummary(selection, displayMode)}${modeSuffix}`;
  switch (selection.fallback) {
    case "none":
      return `${prefix}; showing ${actual}. ${action}`;
    case "current-alternative":
      return `${prefix}; showing ${actual} as fallback because ${compactLimit} is not currently reported. ${action}`;
    case "last-known":
      return `${prefix}; showing last-known ${actual} as fallback because no current usage window is reported. ${action}`;
    case "unavailable":
      return `${prefix}; no usage window is available. ${action}`;
  }
}

export function sidebarUsagePrimaryWindow(
  provider: ProviderUsage,
  compactLimit: CompactLimitOption,
): UsageWindow | null {
  return selectSidebarUsagePrimary(provider, undefined, compactLimit).window;
}

export function sidebarUsagePrimarySummary(
  provider: ProviderUsage,
  compactLimit: CompactLimitOption,
): string {
  return sidebarUsagePrimarySelectionSummary(
    selectSidebarUsagePrimary(provider, undefined, compactLimit),
  );
}

export function mergeLastKnownWindows(
  current: ProviderUsage,
  previous: ProviderUsage | undefined,
): ProviderUsage {
  if (Array.isArray(current.accounts) && current.accounts.length > 0) {
    return current;
  }
  if (previous === undefined || previous.windows.length === 0) return current;

  const currentPair = sidebarUsageWindows(current);
  const previousPair = sidebarUsageWindows(previous);
  const windows = [...current.windows];
  const handledPrevious = new Set<UsageWindow>();
  const hidesFiveHourLimit = isCodexProWithoutFiveHourLimit(
    current,
    currentPair,
  );

  if (previousPair.fiveHour !== null) {
    handledPrevious.add(previousPair.fiveHour);
    if (currentPair.fiveHour === null && !hidesFiveHourLimit) {
      windows.unshift(previousPair.fiveHour);
    }
  }
  if (previousPair.weekly !== null) {
    const alreadyHandled = handledPrevious.has(previousPair.weekly);
    handledPrevious.add(previousPair.weekly);
    if (currentPair.weekly === null && !alreadyHandled) {
      windows.push(previousPair.weekly);
    }
  }

  const currentLabels = new Set(windows.map((window) => window.label));
  for (const window of previous.windows) {
    if (handledPrevious.has(window) || currentLabels.has(window.label)) continue;
    windows.push(window);
    currentLabels.add(window.label);
  }

  return { ...current, windows };
}
