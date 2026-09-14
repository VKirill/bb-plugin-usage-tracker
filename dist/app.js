// bb-plugin-runtime-shim:@get-bb/plugin-sdk/app
var runtime = globalThis.__bbPluginRuntime;
if (runtime == null || runtime.pluginSdkApp == null) {
  throw new Error('Cannot load "@get-bb/plugin-sdk/app": this bundle must be loaded by the BB app, which provides the shared plugin runtime (globalThis.__bbPluginRuntime).');
}
var mod = runtime.pluginSdkApp;
var {
  Markdown,
  ThreadChat,
  definePluginApp,
  experimental_NewThreadComposer,
  experimental_useSidebarThreadActions,
  experimental_useSidebarThreadPullRequest,
  experimental_useSidebarThreadSplit,
  experimental_useSidebarThreads,
  useBbContext,
  useBbNavigate,
  useComposer,
  useComposerView,
  useRealtime,
  useRealtimeConnectionState,
  useRpc,
  useSettings
} = mod;

// lib/usage.ts
function usageLevel(value) {
  if (value === null) return "normal";
  if (!Number.isFinite(value)) {
    throw new TypeError("Usage percentages must be finite numbers");
  }
  if (value >= 95) return "critical";
  if (value >= 80) return "warning";
  return "normal";
}
function formatUsedPercent(value, locale) {
  if (!Number.isFinite(value)) return "\u2014";
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1
  }).format(value);
}
function formatResetCredits(availableCount) {
  return `${availableCount} reset${availableCount === 1 ? "" : "s"} available`;
}
function formatResetTime(value, locale) {
  if (value === null) return "Reset unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Reset unavailable";
  return `Resets ${new Intl.DateTimeFormat(locale, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit"
  }).format(date)}`;
}
function providerStatusLabel(status) {
  switch (status) {
    case "ok":
      return "Available";
    case "not_installed":
      return "Not installed";
    case "unauthenticated":
      return "Sign in required";
    case "expired":
      return "Session expired";
    case "error":
      return "Unavailable";
  }
}

// lib/preferences.ts
var SIDEBAR_PROVIDER_IDS = [
  "claudeCode",
  "codex",
  "cursor",
  "openCode",
  "antigravity",
  "glm"
];
var COMPACT_LIMIT_OPTIONS = ["Weekly", "Five-hour"];
function normalizeCompactLimitOption(value) {
  return COMPACT_LIMIT_OPTIONS.find((option) => option === value) ?? "Weekly";
}

// lib/provider-marks.ts
var PROVIDER_MARKS = {
  codex: {
    title: "OpenAI",
    viewBox: "0 0 24 24",
    fillRule: "evenodd",
    path: "M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.8956zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"
  },
  claudeCode: {
    title: "Claude",
    viewBox: "0 0 149 149",
    path: "M29.05 98.54L58.19 82.19L58.68 80.77L58.19 79.98H56.77L51.9 79.68L35.25 79.23L20.81 78.63L6.82 77.88L3.3 77.13L0 72.78L0.340004 70.61L3.3 68.62L7.54 68.99L16.91 69.63L30.97 70.6L41.17 71.2L56.28 72.77H58.68L59.02 71.8L58.2 71.2L57.56 70.6L43.01 60.74L27.26 50.32L19.01 44.32L14.55 41.28L12.3 38.43L11.33 32.21L15.38 27.75L20.82 28.12L22.21 28.49L27.72 32.73L39.49 41.84L54.86 53.16L57.11 55.03L58.01 54.39L58.12 53.94L57.11 52.25L48.75 37.14L39.83 21.77L35.86 15.4L34.81 11.58C34.44 10.01 34.17 8.69 34.17 7.08L38.78 0.820007L41.33 0L47.48 0.820007L50.07 3.07001L53.89 11.81L60.08 25.57L69.68 44.28L72.49 49.83L73.99 54.97L74.55 56.54H75.52V55.64L76.31 45.1L77.77 32.16L79.19 15.51L79.68 10.82L82 5.2L86.61 2.16L90.21 3.88L93.17 8.12L92.76 10.86L91 22.3L87.55 40.22L85.3 52.22H86.61L88.11 50.72L94.18 42.66L104.38 29.91L108.88 24.85L114.13 19.26L117.5 16.6H123.87L128.56 23.57L126.46 30.77L119.9 39.09L114.46 46.14L106.66 56.64L101.79 65.04L102.24 65.71L103.4 65.6L121.02 61.85L130.54 60.13L141.9 58.18L147.04 60.58L147.6 63.02L145.58 68.01L133.43 71.01L119.18 73.86L97.96 78.88L97.7 79.07L98 79.44L107.56 80.34L111.65 80.56H121.66L140.3 81.95L145.17 85.17L148.09 89.11L147.6 92.11L140.1 95.93L129.98 93.53L106.36 87.91L98.26 85.89H97.14V86.56L103.89 93.16L116.26 104.33L131.75 118.73L132.54 122.29L130.55 125.1L128.45 124.8L114.84 114.56L109.59 109.95L97.7 99.94H96.91V100.99L99.65 105L114.12 126.75L114.87 133.42L113.82 135.59L110.07 136.9L105.95 136.15L97.48 124.26L88.74 110.87L81.69 98.87L80.83 99.36L76.67 144.17L74.72 146.46L70.22 148.18L66.47 145.33L64.48 140.72L66.47 131.61L68.87 119.72L70.82 110.27L72.58 98.53L73.63 94.63L73.56 94.37L72.7 94.48L63.85 106.63L50.39 124.82L39.74 136.22L37.19 137.23L32.77 134.94L33.18 130.85L35.65 127.21L50.39 108.46L59.28 96.84L65.02 90.13L64.98 89.16H64.64L25.49 114.58L18.52 115.48L15.52 112.67L15.89 108.06L17.31 106.56L29.08 98.46L29.04 98.5L29.05 98.54Z"
  },
  cursor: {
    title: "Cursor",
    viewBox: "0 0 24 24",
    path: "M11.503.131 1.891 5.678a.84.84 0 0 0-.42.726v11.188c0 .3.162.575.42.724l9.609 5.55a1 1 0 0 0 .998 0l9.61-5.55a.84.84 0 0 0 .42-.724V6.404a.84.84 0 0 0-.42-.726L12.497.131a1.01 1.01 0 0 0-.996 0M2.657 6.338h18.55c.263 0 .43.287.297.515L12.23 22.918c-.062.107-.229.064-.229-.06V12.335a.59.59 0 0 0-.295-.51l-9.11-5.257c-.109-.063-.064-.23.061-.23"
  },
  grok: {
    title: "Grok Build",
    viewBox: "0.36 0.5 33.33 32",
    path: "M13.2371 21.0407L24.3186 12.8506C24.8619 12.4491 25.6384 12.6057 25.8973 13.2294C27.2597 16.5185 26.651 20.4712 23.9403 23.1851C21.2297 25.8989 17.4581 26.4941 14.0108 25.1386L10.2449 26.8843C15.6463 30.5806 22.2053 29.6665 26.304 25.5601C29.5551 22.3051 30.562 17.8683 29.6205 13.8673L29.629 13.8758C28.2637 7.99809 29.9647 5.64871 33.449 0.844576C33.5314 0.730667 33.6139 0.616757 33.6964 0.5L29.1113 5.09055V5.07631L13.2343 21.0436 M10.9503 23.0313C7.07343 19.3235 7.74185 13.5853 11.0498 10.2763C13.4959 7.82722 17.5036 6.82767 21.0021 8.2971L24.7595 6.55998C24.0826 6.07017 23.215 5.54334 22.2195 5.17313C17.7198 3.31926 12.3326 4.24192 8.67479 7.90126C5.15635 11.4239 4.0499 16.8403 5.94992 21.4622C7.36924 24.9165 5.04257 27.3598 2.69884 29.826C1.86829 30.7002 1.0349 31.5745 0.36364 32.5L10.9474 23.0341"
  },
  openCode: {
    title: "OpenCode",
    viewBox: "-72 -42 384 384",
    paths: [
      { d: "M180 240H60V120H180V240Z", fillOpacity: 0.45 },
      { d: "M180 60H60V240H180V60ZM240 300H0V0H240V300Z" }
    ]
  },
  antigravity: {
    title: "Google Antigravity",
    viewBox: "0 0 16 16",
    path: "M14.1452 14.6818C14.9937 15.3182 16.2664 14.894 15.0997 13.7273C11.5998 10.3333 12.3421 1 7.99366 1C3.64518 1 4.3876 10.3333 0.887603 13.7273C-0.385123 15 0.993664 15.3182 1.84215 14.6818C5.13002 12.4545 4.9179 8.5303 7.99366 8.5303C11.0694 8.5303 10.8573 12.4545 14.1452 14.6818Z"
  },
  glm: {
    title: "GLM (Z.ai)",
    viewBox: "0 0 24 24",
    fillRule: "evenodd",
    path: "M4.5 3h15L11.4 13.2H19.5v2.4H7.2L15.3 5.4H4.5V3Zm3 15.6h12v2.4H7.5v-2.4Z"
  }
};
function providerMark(providerId) {
  return PROVIDER_MARKS[providerId];
}

// lib/sidebar-usage.ts
function highestSidebarUsagePrimary(items) {
  let highest = null;
  for (const item of items) {
    if (item.selection.window === null) continue;
    if (highest === null || item.selection.window.usedPercent > (highest.selection.window?.usedPercent ?? Number.NEGATIVE_INFINITY)) {
      highest = item;
    }
  }
  return highest;
}
function isFiveHourLabel(label) {
  const normalized = label.toLowerCase();
  return normalized.includes("five") || normalized.includes("5 hour") || normalized.includes("5-hour") || normalized.includes("current session");
}
function isWeeklyLabel(label) {
  const normalized = label.toLowerCase();
  return normalized.includes("week") || normalized.includes("seven day") || normalized.includes("7 day") || normalized.includes("7-day");
}
function isCodexProWithoutFiveHourLimit(provider, windows) {
  return provider.id === "codex" && provider.status === "ok" && windows.fiveHour === null && provider.planLabel !== null && /\bpro(?:lite)?\b/iu.test(provider.planLabel);
}
function sidebarUsageWindows(provider) {
  if (provider.id === "cursor") {
    const planWindow = provider.windows.find(
      (window2) => window2.label.toLowerCase().includes("plan")
    ) ?? provider.windows[0] ?? null;
    return {
      fiveHour: null,
      weekly: planWindow
    };
  }
  const matching = (predicate) => {
    const candidates = provider.windows.filter((window2) => predicate(window2.label));
    return (provider.id === "antigravity" ? [...candidates].sort((a, b) => b.usedPercent - a.usedPercent) : candidates)[0] ?? null;
  };
  return {
    fiveHour: matching((label) => isFiveHourLabel(label)),
    weekly: matching((label) => isWeeklyLabel(label))
  };
}
function sidebarUsageDetailRows(provider) {
  if (provider.id === "antigravity" || provider.id === "cursor") {
    return provider.windows.map((window2) => ({ label: window2.label, window: window2 }));
  }
  const pair = sidebarUsageWindows(provider);
  const selected = /* @__PURE__ */ new Set();
  if (pair.fiveHour !== null) selected.add(pair.fiveHour);
  if (pair.weekly !== null) selected.add(pair.weekly);
  return [
    ...isCodexProWithoutFiveHourLimit(provider, pair) ? [] : [{ label: "5-hour limit", window: pair.fiveHour }],
    { label: "Weekly limit", window: pair.weekly },
    ...provider.windows.filter((window2) => !selected.has(window2)).map((window2) => ({ label: window2.label, window: window2 }))
  ];
}
function windowForKind(windows, kind) {
  return kind === "Weekly" ? windows.weekly : windows.fiveHour;
}
function alternateKind(kind) {
  return kind === "Weekly" ? "Five-hour" : "Weekly";
}
function selectSidebarUsagePrimary(currentProvider, lastKnownProvider, compactLimit) {
  const alternative = alternateKind(compactLimit);
  if (currentProvider !== void 0) {
    const currentWindows = sidebarUsageWindows(currentProvider);
    const preferredWindow = windowForKind(currentWindows, compactLimit);
    if (preferredWindow !== null) {
      return {
        window: preferredWindow,
        actualKind: compactLimit,
        fallback: "none"
      };
    }
    const alternativeWindow = windowForKind(currentWindows, alternative);
    if (alternativeWindow !== null) {
      return {
        window: alternativeWindow,
        actualKind: alternative,
        fallback: "current-alternative"
      };
    }
  }
  if (lastKnownProvider !== void 0) {
    const lastKnownWindows = sidebarUsageWindows(lastKnownProvider);
    const preferredWindow = windowForKind(lastKnownWindows, compactLimit);
    if (preferredWindow !== null) {
      return {
        window: preferredWindow,
        actualKind: compactLimit,
        fallback: "last-known"
      };
    }
    const alternativeWindow = windowForKind(lastKnownWindows, alternative);
    if (alternativeWindow !== null) {
      return {
        window: alternativeWindow,
        actualKind: alternative,
        fallback: "last-known"
      };
    }
  }
  return { window: null, actualKind: null, fallback: "unavailable" };
}
function sidebarUsagePrimarySelectionSummary(selection) {
  return selection.window === null ? "\u2014%" : `${formatUsedPercent(selection.window.usedPercent)}%`;
}
function sidebarUsagePrimaryAccessibleText(providerName, compactLimit, selection, expanded = false) {
  const prefix = `${providerName} compact usage: ${compactLimit} configured`;
  const action = `${expanded ? "Close" : "Open"} ${providerName} usage details.`;
  if (selection.window === null || selection.actualKind === null) {
    return `${prefix}; no usage window is available. ${action}`;
  }
  const actual = `${selection.actualKind} ${sidebarUsagePrimarySelectionSummary(selection)}`;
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
function mergeLastKnownWindows(current, previous) {
  if (previous === void 0 || previous.windows.length === 0) return current;
  const currentPair = sidebarUsageWindows(current);
  const previousPair = sidebarUsageWindows(previous);
  const windows = [...current.windows];
  const handledPrevious = /* @__PURE__ */ new Set();
  const hidesFiveHourLimit = isCodexProWithoutFiveHourLimit(
    current,
    currentPair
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
  const currentLabels = new Set(windows.map((window2) => window2.label));
  for (const window2 of previous.windows) {
    if (handledPrevious.has(window2) || currentLabels.has(window2.label)) continue;
    windows.push(window2);
    currentLabels.add(window2.label);
  }
  return { ...current, windows };
}

// lib/sidebar-strip.ts
var ROOT_ATTRIBUTE = "data-usage-tracker-sidebar";
var CACHE_KEY = "bb:usage-tracker:sidebar:last-known";
var PREFERENCES_CACHE_KEY = "bb:usage-tracker:sidebar:enabled-providers";
var COMPACT_LIMIT_CACHE_KEY = "bb:usage-tracker:sidebar:compact-limit";
var AUTO_REFRESH_MS = 5 * 6e4;
var PREFERENCES_REFRESH_MS = 5e3;
var SVG_NAMESPACE = "http://www.w3.org/2000/svg";
var DETAILS_ID_PREFIX = "usage-tracker-sidebar-details";
var OVERVIEW_DETAILS_ID = "usage-tracker-sidebar-overview";
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className !== void 0) node.className = className;
  if (text !== void 0) node.textContent = text;
  return node;
}
async function callResetRpc(method, body, signal) {
  const response = await fetch(
    `/api/v1/plugins/usage-tracker/rpc/${method}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
      signal
    }
  );
  const payload = await response.json();
  if (!response.ok || !payload.ok || payload.result === void 0) {
    throw new Error(payload.error?.message ?? "Usage reset is unavailable.");
  }
  return payload.result;
}
function providerGlyph(providerId) {
  const mark = providerMark(providerId);
  const svg = document.createElementNS(SVG_NAMESPACE, "svg");
  svg.setAttribute("viewBox", mark.viewBox);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  if (mark.fillRule !== void 0) svg.setAttribute("fill-rule", mark.fillRule);
  const paths = mark.paths ?? (mark.path === void 0 ? [] : [{ d: mark.path }]);
  for (const definition of paths) {
    const path = document.createElementNS(SVG_NAMESPACE, "path");
    path.setAttribute("d", definition.d);
    if (definition.fillOpacity !== void 0) {
      path.setAttribute("fill-opacity", String(definition.fillOpacity));
    }
    svg.append(path);
  }
  return svg;
}
function summaryGlyph() {
  const svg = document.createElementNS(SVG_NAMESPACE, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG_NAMESPACE, "path");
  path.setAttribute(
    "d",
    "M4 19h16v2H4zm1-7h3v6H5zm5-5h3v11h-3zm5 3h3v8h-3z"
  );
  svg.append(path);
  return svg;
}
function refreshGlyph() {
  const svg = document.createElementNS(SVG_NAMESPACE, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = document.createElementNS(SVG_NAMESPACE, "path");
  path.setAttribute("d", "M20 6v5h-5M4 18v-5h5M6.1 9a7 7 0 0 1 11.7-2.5L20 11M4 13l2.2 4.5A7 7 0 0 0 18 15");
  svg.append(path);
  return svg;
}
function closeGlyph() {
  const svg = document.createElementNS(SVG_NAMESPACE, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  const first = document.createElementNS(SVG_NAMESPACE, "path");
  first.setAttribute("d", "M7 7l10 10");
  const second = document.createElementNS(SVG_NAMESPACE, "path");
  second.setAttribute("d", "M17 7L7 17");
  svg.append(first, second);
  return svg;
}
function emptyProvider(providerId) {
  const names = {
    claudeCode: "Claude Code",
    codex: "Codex",
    cursor: "Cursor",
    openCode: "OpenCode",
    antigravity: "Antigravity",
    glm: "GLM",
    grok: "Grok"
  };
  return {
    id: providerId,
    name: names[providerId] ?? "Unknown",
    status: "error",
    accountEmail: null,
    planLabel: null,
    message: "Usage is loading.",
    windows: []
  };
}
function readCachedSnapshot() {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    if (value === null || typeof value !== "object" || !Array.isArray(value.providers)) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}
function cacheSnapshot(snapshot) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(snapshot));
  } catch {
  }
}
function isSidebarProviderId(value) {
  return SIDEBAR_PROVIDER_IDS.some((providerId) => providerId === value);
}
function detailsId(providerId) {
  return `${DETAILS_ID_PREFIX}-${providerId}`;
}
function activeSidebarFocusTarget(root) {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !root.contains(active)) return null;
  if (active.classList.contains("usage-tracker-sidebar__close")) {
    return { kind: "close" };
  }
  if (active.classList.contains("usage-tracker-sidebar__windows")) {
    return { kind: "windows" };
  }
  if (active.classList.contains("usage-tracker-sidebar__refresh")) {
    return { kind: "refresh" };
  }
  if (active.classList.contains("usage-tracker-sidebar__reset-action")) {
    return { kind: "reset" };
  }
  if (active.classList.contains("usage-tracker-sidebar__summary")) {
    return { kind: "summary" };
  }
  if (isSidebarProviderId(active.dataset.provider)) {
    return { kind: "provider", providerId: active.dataset.provider };
  }
  return null;
}
function focusSidebarTarget(root, target) {
  let element2;
  switch (target.kind) {
    case "provider":
      element2 = Array.from(
        root.querySelectorAll(
          ".usage-tracker-sidebar__provider, .usage-tracker-sidebar__overview-provider"
        )
      ).find((candidate) => candidate.dataset.provider === target.providerId) ?? null;
      break;
    case "summary":
      element2 = root.querySelector(
        ".usage-tracker-sidebar__summary"
      );
      break;
    case "close":
      element2 = root.querySelector(
        ".usage-tracker-sidebar__close"
      );
      break;
    case "windows":
      element2 = root.querySelector(
        ".usage-tracker-sidebar__windows"
      );
      break;
    case "refresh":
      element2 = root.querySelector(
        ".usage-tracker-sidebar__refresh"
      );
      break;
    case "reset":
      element2 = root.querySelector(
        ".usage-tracker-sidebar__reset-confirm"
      );
      if (element2 === null) {
        element2 = root.querySelector(
          ".usage-tracker-sidebar__reset-start"
        );
      }
      break;
  }
  element2?.focus({ preventScroll: true });
  return element2 !== null && document.activeElement === element2;
}
function readCachedProviderIds() {
  try {
    const value = JSON.parse(
      localStorage.getItem(PREFERENCES_CACHE_KEY) ?? "null"
    );
    if (!Array.isArray(value) || value.some((providerId) => !isSidebarProviderId(providerId)) || new Set(value).size !== value.length) {
      return [...SIDEBAR_PROVIDER_IDS];
    }
    return SIDEBAR_PROVIDER_IDS.filter(
      (providerId) => value.includes(providerId)
    );
  } catch {
    return [...SIDEBAR_PROVIDER_IDS];
  }
}
function cacheProviderIds(providerIds) {
  try {
    localStorage.setItem(PREFERENCES_CACHE_KEY, JSON.stringify(providerIds));
  } catch {
  }
}
function readCachedCompactLimit() {
  try {
    const value = JSON.parse(
      localStorage.getItem(COMPACT_LIMIT_CACHE_KEY) ?? "null"
    );
    return normalizeCompactLimitOption(value);
  } catch {
    return "Weekly";
  }
}
function cacheCompactLimit(compactLimit) {
  try {
    localStorage.setItem(COMPACT_LIMIT_CACHE_KEY, JSON.stringify(compactLimit));
  } catch {
  }
}
function mergeSnapshot(current, previous) {
  return {
    ...current,
    providers: current.providers.map(
      (provider) => mergeLastKnownWindows(
        provider,
        previous?.providers.find((candidate) => candidate.id === provider.id)
      )
    )
  };
}
function progressRail(window2) {
  const rail = element("span", "usage-tracker-sidebar__rail");
  rail.dataset.level = usageLevel(window2?.usedPercent ?? null);
  const fill = element("span", "usage-tracker-sidebar__fill");
  fill.style.width = `${window2?.barPercent ?? 0}%`;
  if (window2 === null) rail.dataset.empty = "true";
  rail.append(fill);
  return rail;
}
function detailWindowRow(label, window2) {
  const row = element("div", "usage-tracker-sidebar__window");
  row.dataset.level = usageLevel(window2?.usedPercent ?? null);
  const heading = element("div", "usage-tracker-sidebar__window-heading");
  heading.append(
    element("span", void 0, label),
    element(
      "strong",
      void 0,
      window2 === null ? "\u2014" : `${formatUsedPercent(window2.usedPercent)}%`
    )
  );
  row.append(heading, progressRail(window2));
  row.append(
    element(
      "span",
      "usage-tracker-sidebar__reset",
      window2 === null ? "No limit reported" : formatResetTime(window2.resetsAt)
    )
  );
  return row;
}
function resetActionButton(label, className, disabled, onClick) {
  const button = element(
    "button",
    `usage-tracker-sidebar__reset-action ${className}`,
    label
  );
  button.type = "button";
  button.disabled = disabled;
  button.setAttribute("aria-disabled", String(disabled));
  button.addEventListener("click", onClick);
  return button;
}
function resetSection(provider, actions) {
  const section = element("div", "usage-tracker-sidebar__resets");
  const heading = element("div", "usage-tracker-sidebar__reset-heading");
  const count = provider.resetCredits?.availableCount ?? null;
  heading.append(element("span", void 0, "Usage resets"));
  section.append(heading);
  const summary = element(
    "p",
    "usage-tracker-sidebar__reset-summary",
    count === null ? "Reset availability unavailable." : formatResetCredits(count)
  );
  section.append(summary);
  if (count !== null && count > 0) {
    if (actions.confirmation === null) {
      section.append(
        resetActionButton(
          actions.isPreparing ? "Checking reset availability\u2026" : "Use a reset\u2026",
          "usage-tracker-sidebar__reset-start",
          actions.isPreparing || actions.isConsuming,
          actions.onPrepare
        )
      );
    } else {
      const confirmation = element(
        "div",
        "usage-tracker-sidebar__reset-confirmation"
      );
      confirmation.setAttribute("role", "alertdialog");
      confirmation.setAttribute("aria-label", "Confirm usage reset");
      confirmation.append(
        element(
          "p",
          void 0,
          `Use one of your ${actions.confirmation.availableCount} usage resets? This consumes one reset and immediately resets an eligible Codex usage window.`
        )
      );
      const confirmationActions = element(
        "div",
        "usage-tracker-sidebar__reset-actions"
      );
      confirmationActions.append(
        resetActionButton(
          "Cancel",
          "usage-tracker-sidebar__reset-cancel",
          actions.isConsuming,
          actions.onCancel
        ),
        resetActionButton(
          actions.isConsuming ? "Using reset\u2026" : "Yes, use reset",
          "usage-tracker-sidebar__reset-confirm",
          actions.isConsuming,
          actions.onConsume
        )
      );
      confirmation.append(confirmationActions);
      section.append(confirmation);
    }
  }
  if (actions.message !== null) {
    const message = element(
      "p",
      "usage-tracker-sidebar__reset-message",
      actions.message.text
    );
    message.dataset.kind = actions.message.kind;
    message.setAttribute(
      "role",
      actions.message.kind === "error" ? "alert" : "status"
    );
    section.append(message);
  }
  return section;
}
function detailsCard(provider, onClose, refresh, resetActions) {
  const card = element("div", "usage-tracker-sidebar__details");
  card.id = detailsId(provider.id);
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", `${provider.name} usage limits`);
  const header = element("div", "usage-tracker-sidebar__details-header");
  const identity = element("div", "usage-tracker-sidebar__details-identity");
  const mark = element("span", "usage-tracker-sidebar__details-mark");
  mark.dataset.provider = provider.id;
  mark.append(providerGlyph(provider.id));
  const title = element("div");
  title.append(
    element("strong", void 0, provider.name),
    element(
      "span",
      void 0,
      provider.status === "ok" ? "Subscription usage" : providerStatusLabel(provider.status)
    )
  );
  identity.append(mark, title);
  const close = element("button", "usage-tracker-sidebar__close");
  close.type = "button";
  close.setAttribute("aria-label", "Close usage details");
  close.append(closeGlyph());
  close.addEventListener("click", onClose);
  const actions = element("div", "usage-tracker-sidebar__details-actions");
  actions.append(refresh, close);
  header.append(identity, actions);
  const windows = element("div", "usage-tracker-sidebar__windows");
  windows.tabIndex = 0;
  windows.setAttribute("role", "region");
  windows.setAttribute("aria-label", `${provider.name} usage windows`);
  const detailRows = sidebarUsageDetailRows(provider);
  windows.dataset.hasFiveHour = String(
    detailRows.some((row) => row.label === "5-hour limit")
  );
  windows.append(
    ...detailRows.map(({ label, window: window2 }) => detailWindowRow(label, window2))
  );
  card.append(header, windows);
  if (provider.id === "codex") {
    card.append(resetSection(provider, resetActions));
  }
  if (provider.status !== "ok" && provider.message !== null) {
    const message = element(
      "p",
      "usage-tracker-sidebar__message",
      provider.message
    );
    if (provider.windows.length > 0) message.prepend("Last known values \xB7 ");
    card.append(message);
  }
  return card;
}
function overviewCard(items, compactLimit, onClose, onSelect, refresh) {
  const card = element(
    "div",
    "usage-tracker-sidebar__details usage-tracker-sidebar__overview"
  );
  card.id = OVERVIEW_DETAILS_ID;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Agent usage overview");
  const header = element("div", "usage-tracker-sidebar__details-header");
  const identity = element("div", "usage-tracker-sidebar__details-identity");
  const mark = element("span", "usage-tracker-sidebar__details-mark");
  mark.append(summaryGlyph());
  const title = element("div");
  title.append(
    element("strong", void 0, "Agent usage"),
    element("span", void 0, `${items.length} providers`)
  );
  identity.append(mark, title);
  const close = element("button", "usage-tracker-sidebar__close");
  close.type = "button";
  close.setAttribute("aria-label", "Close usage overview");
  close.append(closeGlyph());
  close.addEventListener("click", onClose);
  const actions = element("div", "usage-tracker-sidebar__details-actions");
  actions.append(refresh, close);
  header.append(identity, actions);
  const list = element("div", "usage-tracker-sidebar__overview-list");
  list.setAttribute("role", "region");
  list.setAttribute("aria-label", "Provider usage");
  for (const item of items) {
    const providerId = item.provider.id;
    const row = element("button", "usage-tracker-sidebar__overview-provider");
    row.type = "button";
    row.dataset.provider = providerId;
    row.dataset.status = item.provider.status;
    row.dataset.level = usageLevel(item.selection.window?.usedPercent ?? null);
    row.setAttribute("aria-haspopup", "dialog");
    row.setAttribute("aria-controls", detailsId(providerId));
    row.setAttribute(
      "aria-label",
      sidebarUsagePrimaryAccessibleText(
        item.provider.name,
        compactLimit,
        item.selection
      )
    );
    const providerMark2 = element("span", "usage-tracker-sidebar__details-mark");
    providerMark2.dataset.provider = providerId;
    providerMark2.append(providerGlyph(providerId));
    const name = element(
      "span",
      "usage-tracker-sidebar__overview-name",
      item.provider.name
    );
    const reading = element(
      "span",
      "usage-tracker-sidebar__reading",
      sidebarUsagePrimarySelectionSummary(item.selection)
    );
    row.append(providerMark2, name, progressRail(item.selection.window), reading);
    row.addEventListener("click", () => onSelect(providerId));
    list.append(row);
  }
  card.append(header, list);
  return card;
}
function visibleSidebarFooterMenu() {
  const footers = Array.from(
    document.querySelectorAll('[data-sidebar="footer"]')
  );
  const footer = footers.find((footer2) => footer2.getClientRects().length > 0) ?? footers[0] ?? null;
  return footer?.querySelector('[data-sidebar="menu"]') ?? null;
}
function mountSidebarUsageStrip(signal) {
  let root = null;
  let lastKnownSnapshot = readCachedSnapshot();
  let currentSnapshot = null;
  let enabledProviderIds = readCachedProviderIds();
  let compactLimit = readCachedCompactLimit();
  let selectedProviderId = null;
  let isOverviewOpen = false;
  let isLoading = false;
  let isLoadingPreferences = false;
  let lastError = null;
  let lastLoadedAt = 0;
  let requestController = null;
  let preferencesRequestController = null;
  let resetRequestController = null;
  let resetConfirmation = null;
  let resetMessage = null;
  let isPreparingReset = false;
  let isConsumingReset = false;
  let ensureFrame = null;
  let requestedFocus = null;
  let disposed = false;
  const providerFor = (providerId) => lastKnownSnapshot?.providers.find(
    (provider) => provider.id === providerId
  ) ?? emptyProvider(providerId);
  const overviewItems = () => enabledProviderIds.map((providerId) => {
    const provider = providerFor(providerId);
    return {
      provider,
      selection: selectSidebarUsagePrimary(
        currentSnapshot?.providers.find(
          (candidate) => candidate.id === providerId
        ),
        provider,
        compactLimit
      )
    };
  });
  const refreshButton = () => {
    const refresh = element("button", "usage-tracker-sidebar__refresh");
    refresh.type = "button";
    refresh.setAttribute("aria-disabled", String(isLoading));
    refresh.dataset.loading = String(isLoading);
    if (lastError !== null) refresh.dataset.error = "true";
    refresh.setAttribute(
      "aria-label",
      isLoading ? "Refreshing agent usage" : "Refresh agent usage"
    );
    refresh.title = lastError ?? "Refresh agent usage";
    refresh.append(refreshGlyph());
    refresh.addEventListener("click", () => void load());
    return refresh;
  };
  async function prepareReset() {
    if (selectedProviderId !== "codex" || isPreparingReset || isConsumingReset || disposed) {
      return;
    }
    isPreparingReset = true;
    resetMessage = null;
    render();
    const controller = new AbortController();
    resetRequestController = controller;
    const abortRequest = () => controller.abort();
    signal.addEventListener("abort", abortRequest, { once: true });
    try {
      const result = await callResetRpc(
        "prepareReset",
        null,
        controller.signal
      );
      if (result.outcome === "ready" && typeof result.confirmationToken === "string" && result.confirmationToken.length > 0 && typeof result.availableCount === "number" && Number.isSafeInteger(result.availableCount) && result.availableCount > 0 && typeof result.expiresAtMs === "number" && Number.isSafeInteger(result.expiresAtMs)) {
        resetConfirmation = {
          confirmationToken: result.confirmationToken,
          availableCount: result.availableCount,
          expiresAtMs: result.expiresAtMs
        };
        requestedFocus = { kind: "reset" };
      } else {
        resetConfirmation = null;
        resetMessage = {
          kind: "error",
          text: result.message ?? "Usage reset is unavailable."
        };
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        resetConfirmation = null;
        resetMessage = {
          kind: "error",
          text: error instanceof Error ? error.message : "Usage reset is unavailable."
        };
      }
    } finally {
      signal.removeEventListener("abort", abortRequest);
      if (resetRequestController === controller) {
        resetRequestController = null;
      }
      isPreparingReset = false;
      render();
    }
  }
  function cancelResetConfirmation() {
    if (isConsumingReset) return;
    resetConfirmation = null;
    resetMessage = null;
    requestedFocus = { kind: "reset" };
    render();
  }
  async function consumeReset() {
    if (selectedProviderId !== "codex" || resetConfirmation === null || isConsumingReset || disposed) {
      return;
    }
    const confirmationToken = resetConfirmation.confirmationToken;
    isConsumingReset = true;
    resetMessage = {
      kind: "info",
      text: "Sending usage reset\u2026"
    };
    render();
    const controller = new AbortController();
    resetRequestController = controller;
    const abortRequest = () => controller.abort();
    signal.addEventListener("abort", abortRequest, { once: true });
    try {
      const result = await callResetRpc(
        "consumeReset",
        { confirmationToken },
        controller.signal
      );
      resetConfirmation = null;
      switch (result.outcome) {
        case "reset":
          resetMessage = {
            kind: "success",
            text: "Usage reset. Refreshing limits."
          };
          break;
        case "alreadyRedeemed":
          resetMessage = {
            kind: "success",
            text: "Usage reset was already applied. Refreshing limits."
          };
          break;
        case "nothingToReset":
          resetMessage = {
            kind: "info",
            text: "No eligible usage window needed a reset."
          };
          break;
        case "noCredit":
          resetMessage = {
            kind: "error",
            text: "No usage resets are available now."
          };
          break;
        case "confirmation-expired":
          resetMessage = {
            kind: "error",
            text: "That reset confirmation expired. Choose Use a reset again."
          };
          break;
        case "confirmation-invalid":
          resetMessage = {
            kind: "error",
            text: "That reset confirmation is no longer valid."
          };
          break;
      }
      void load();
    } catch (error) {
      if (!controller.signal.aborted) {
        resetMessage = {
          kind: "error",
          text: error instanceof Error ? error.message : "Usage reset is unavailable."
        };
      }
    } finally {
      signal.removeEventListener("abort", abortRequest);
      if (resetRequestController === controller) {
        resetRequestController = null;
      }
      isConsumingReset = false;
      render();
    }
  }
  const render = () => {
    if (root === null) return;
    const focusTarget = requestedFocus ?? activeSidebarFocusTarget(root);
    requestedFocus = null;
    const previousDialog = root.querySelector(
      ".usage-tracker-sidebar__details"
    );
    const previousWindows = root.querySelector(
      ".usage-tracker-sidebar__windows"
    );
    const previousScrollTop = selectedProviderId !== null && previousDialog?.id === detailsId(selectedProviderId) ? previousWindows?.scrollTop ?? 0 : 0;
    root.dataset.providerCount = String(enabledProviderIds.length);
    root.hidden = enabledProviderIds.length === 0;
    if (enabledProviderIds.length === 0) {
      root.replaceChildren();
      return;
    }
    const items = overviewItems();
    const content = [];
    if (selectedProviderId !== null) {
      const providerId = selectedProviderId;
      content.push(
        detailsCard(
          providerFor(providerId),
          () => {
            selectedProviderId = null;
            resetConfirmation = null;
            resetMessage = null;
            requestedFocus = { kind: "provider", providerId };
            render();
          },
          refreshButton(),
          {
            confirmation: resetConfirmation,
            message: resetMessage,
            isPreparing: isPreparingReset,
            isConsuming: isConsumingReset,
            onPrepare: () => void prepareReset(),
            onCancel: cancelResetConfirmation,
            onConsume: () => void consumeReset()
          }
        )
      );
    } else if (isOverviewOpen && items.length > 2) {
      content.push(
        overviewCard(
          items,
          compactLimit,
          () => {
            isOverviewOpen = false;
            requestedFocus = { kind: "summary" };
            render();
          },
          (providerId) => {
            selectedProviderId = providerId;
            resetConfirmation = null;
            resetMessage = null;
            requestedFocus = { kind: "close" };
            render();
          },
          refreshButton()
        )
      );
    }
    const strip = element("div", "usage-tracker-sidebar__strip");
    strip.dataset.providerCount = String(enabledProviderIds.length);
    strip.setAttribute("role", "group");
    strip.setAttribute("aria-label", "Agent usage limits");
    if (items.length > 2) {
      const highest = highestSidebarUsagePrimary(items);
      const additionalCount = items.length - 1;
      const primarySummary = highest === null ? "\u2014%" : sidebarUsagePrimarySelectionSummary(highest.selection);
      const overviewIsVisible = isOverviewOpen && selectedProviderId === null;
      const action = overviewIsVisible ? "Close" : "Open";
      const accessibleText = highest === null ? `Agent usage overview: no usage window is available across ${items.length} providers. ${action} usage overview.` : `Agent usage overview: highest is ${highest.provider.name} ${primarySummary}; ${additionalCount} additional provider${additionalCount === 1 ? "" : "s"}. ${action} usage overview.`;
      const summary = element("button", "usage-tracker-sidebar__summary");
      summary.type = "button";
      summary.dataset.level = usageLevel(
        highest?.selection.window?.usedPercent ?? null
      );
      summary.setAttribute("aria-haspopup", "dialog");
      summary.setAttribute("aria-controls", OVERVIEW_DETAILS_ID);
      summary.setAttribute("aria-expanded", String(overviewIsVisible));
      summary.setAttribute("aria-label", accessibleText);
      summary.title = accessibleText;
      const mark = element("span", "usage-tracker-sidebar__summary-mark");
      if (highest === null) {
        mark.append(summaryGlyph());
      } else {
        const providerId = highest.provider.id;
        mark.dataset.provider = providerId;
        mark.append(providerGlyph(providerId));
      }
      summary.append(
        mark,
        element(
          "span",
          "usage-tracker-sidebar__reading",
          isLoading && lastKnownSnapshot === null ? "\u2026" : primarySummary
        ),
        element(
          "span",
          "usage-tracker-sidebar__summary-count",
          `+${additionalCount}`
        )
      );
      summary.addEventListener("click", () => {
        isOverviewOpen = !overviewIsVisible;
        requestedFocus = isOverviewOpen ? { kind: "close" } : { kind: "summary" };
        render();
      });
      strip.append(summary);
    } else {
      for (const item of items) {
        const providerId = item.provider.id;
        const provider = item.provider;
        const primary = item.selection;
        const primaryAccessibleText = sidebarUsagePrimaryAccessibleText(
          provider.name,
          compactLimit,
          primary,
          selectedProviderId === providerId
        );
        const button = element("button", "usage-tracker-sidebar__provider");
        button.type = "button";
        button.dataset.provider = providerId;
        button.dataset.status = provider.status;
        button.dataset.level = usageLevel(primary.window?.usedPercent ?? null);
        button.setAttribute("aria-haspopup", "dialog");
        button.setAttribute("aria-controls", detailsId(providerId));
        button.setAttribute(
          "aria-expanded",
          String(selectedProviderId === providerId)
        );
        button.setAttribute("aria-label", primaryAccessibleText);
        button.title = primaryAccessibleText;
        const mark = element("span", "usage-tracker-sidebar__mark");
        mark.append(providerGlyph(providerId));
        const primarySummary = sidebarUsagePrimarySelectionSummary(primary);
        const reading = element(
          "span",
          "usage-tracker-sidebar__reading",
          isLoading && lastKnownSnapshot === null ? "\u2026" : primarySummary
        );
        button.append(mark, progressRail(primary.window), reading);
        button.addEventListener("click", () => {
          if (isConsumingReset) return;
          isOverviewOpen = false;
          const isClosing = selectedProviderId === providerId;
          selectedProviderId = isClosing ? null : providerId;
          resetConfirmation = null;
          resetMessage = null;
          requestedFocus = isClosing ? { kind: "provider", providerId } : { kind: "close" };
          render();
        });
        strip.append(button);
      }
    }
    strip.append(refreshButton());
    content.push(strip);
    root.replaceChildren(...content);
    const nextWindows = root.querySelector(
      ".usage-tracker-sidebar__windows"
    );
    if (nextWindows !== null) nextWindows.scrollTop = previousScrollTop;
    if (focusTarget !== null) focusSidebarTarget(root, focusTarget);
  };
  const ensureMounted = () => {
    if (disposed) return;
    const footerMenu = visibleSidebarFooterMenu();
    if (footerMenu === null) {
      root?.remove();
      root = null;
      return;
    }
    if (root !== null && root.parentElement === footerMenu) return;
    root?.remove();
    root = element("li", "usage-tracker-sidebar");
    root.setAttribute(ROOT_ATTRIBUTE, "");
    root.setAttribute("data-sidebar", "menu-item");
    footerMenu.append(root);
    render();
  };
  const scheduleEnsureMounted = () => {
    if (ensureFrame !== null || disposed) return;
    ensureFrame = requestAnimationFrame(() => {
      ensureFrame = null;
      ensureMounted();
    });
  };
  const load = async () => {
    if (isLoading || disposed) return;
    isLoading = true;
    lastError = null;
    render();
    requestController = new AbortController();
    const abortRequest = () => requestController?.abort();
    signal.addEventListener("abort", abortRequest, { once: true });
    try {
      const response = await fetch(
        "/api/v1/plugins/usage-tracker/rpc/getUsage",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ threadId: null }),
          credentials: "same-origin",
          signal: requestController.signal
        }
      );
      const payload = await response.json();
      if (!response.ok || !payload.ok || payload.result === void 0) {
        throw new Error(payload.error?.message ?? "Usage is unavailable.");
      }
      currentSnapshot = payload.result;
      lastKnownSnapshot = mergeSnapshot(currentSnapshot, lastKnownSnapshot);
      cacheSnapshot(lastKnownSnapshot);
      lastLoadedAt = Date.now();
    } catch (error) {
      if (!requestController.signal.aborted) {
        lastError = error instanceof Error ? error.message : "Usage is unavailable.";
      }
    } finally {
      signal.removeEventListener("abort", abortRequest);
      requestController = null;
      isLoading = false;
      render();
    }
  };
  const syncPreferences = async () => {
    if (isLoadingPreferences || disposed) return;
    isLoadingPreferences = true;
    preferencesRequestController = new AbortController();
    const abortRequest = () => preferencesRequestController?.abort();
    signal.addEventListener("abort", abortRequest, { once: true });
    try {
      const response = await fetch(
        "/api/v1/plugins/usage-tracker/rpc/getPreferences",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "null",
          credentials: "same-origin",
          signal: preferencesRequestController.signal
        }
      );
      const payload = await response.json();
      if (!response.ok || !payload.ok || payload.result === void 0) return;
      const nextProviderIds = SIDEBAR_PROVIDER_IDS.filter(
        (providerId) => payload.result?.enabledProviderIds.includes(providerId)
      );
      const nextCompactLimit = normalizeCompactLimitOption(
        payload.result.compactLimit
      );
      const newlyEnabled = nextProviderIds.some(
        (providerId) => !enabledProviderIds.includes(providerId)
      );
      const changed = nextCompactLimit !== compactLimit || nextProviderIds.length !== enabledProviderIds.length || nextProviderIds.some(
        (providerId, index) => providerId !== enabledProviderIds[index]
      );
      if (!changed) return;
      enabledProviderIds = nextProviderIds;
      compactLimit = nextCompactLimit;
      if (enabledProviderIds.length <= 2) isOverviewOpen = false;
      if (selectedProviderId !== null && !enabledProviderIds.includes(selectedProviderId)) {
        selectedProviderId = null;
        resetConfirmation = null;
        resetMessage = null;
        requestedFocus = enabledProviderIds.length > 2 ? { kind: "summary" } : { kind: "refresh" };
      }
      cacheProviderIds(enabledProviderIds);
      cacheCompactLimit(compactLimit);
      render();
      if (newlyEnabled) void load();
    } catch {
    } finally {
      signal.removeEventListener("abort", abortRequest);
      preferencesRequestController = null;
      isLoadingPreferences = false;
    }
  };
  const observer = new MutationObserver(scheduleEnsureMounted);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  ensureMounted();
  void load();
  void syncPreferences();
  const refreshInterval = window.setInterval(() => void load(), AUTO_REFRESH_MS);
  const preferencesRefreshInterval = window.setInterval(
    () => void syncPreferences(),
    PREFERENCES_REFRESH_MS
  );
  const refreshIfStale = () => {
    void syncPreferences();
    if (Date.now() - lastLoadedAt > 6e4) void load();
  };
  window.addEventListener("focus", refreshIfStale, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden) refreshIfStale();
    },
    { signal }
  );
  document.addEventListener(
    "pointerdown",
    (event) => {
      if ((selectedProviderId !== null || isOverviewOpen) && root !== null && event.target instanceof Node && !root.contains(event.target)) {
        selectedProviderId = null;
        isOverviewOpen = false;
        resetConfirmation = null;
        resetMessage = null;
        render();
      }
    },
    { signal }
  );
  window.addEventListener(
    "keydown",
    (event) => {
      const active = document.activeElement;
      const belongsToUsageTracker = root !== null && (event.target instanceof Node && root.contains(event.target) || active instanceof Node && root.contains(active));
      if (event.key === "Escape" && (selectedProviderId !== null || isOverviewOpen) && belongsToUsageTracker) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (selectedProviderId !== null) {
          const providerId = selectedProviderId;
          selectedProviderId = null;
          resetConfirmation = null;
          resetMessage = null;
          requestedFocus = { kind: "provider", providerId };
        } else {
          isOverviewOpen = false;
          requestedFocus = { kind: "summary" };
        }
        render();
      }
    },
    { capture: true, signal }
  );
  return () => {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    if (ensureFrame !== null) cancelAnimationFrame(ensureFrame);
    window.clearInterval(refreshInterval);
    window.clearInterval(preferencesRefreshInterval);
    requestController?.abort();
    preferencesRequestController?.abort();
    resetRequestController?.abort();
    root?.remove();
    root = null;
  };
}

// app.tsx
var app_default = definePluginApp((app) => {
  app.contentScripts.register({
    id: "sidebar-usage-strip",
    mount: ({ signal }) => mountSidebarUsageStrip(signal)
  });
});
export {
  app_default as default
};
