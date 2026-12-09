import { experimental_defineHostEntry } from "@get-bb/plugin-sdk/host";
import {
  readHostAntigravityPoolUsage,
  usageTrackerHostContract,
} from "./lib/antigravity-pool-probe.ts";
import { readHostClaudePoolUsage } from "./lib/claude-pool-probe.ts";
import { readHostMusePoolUsage } from "./lib/muse-pool-probe.ts";

export default experimental_defineHostEntry({
  contract: usageTrackerHostContract,
  handlers: {
    getAntigravityPoolUsage: ({ refresh }) =>
      readHostAntigravityPoolUsage({ refresh: Boolean(refresh) }),
    getMusePoolUsage: ({ refresh }) =>
      readHostMusePoolUsage({ refresh: Boolean(refresh) }),
    getClaudePoolUsage: ({ refresh }) =>
      readHostClaudePoolUsage({ refresh: Boolean(refresh) }),
  },
});
