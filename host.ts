import { experimental_defineHostEntry } from "@get-bb/plugin-sdk/host";
import {
  readHostAntigravityPoolUsage,
  usageTrackerHostContract,
} from "./lib/antigravity-pool-probe.ts";

export default experimental_defineHostEntry({
  contract: usageTrackerHostContract,
  handlers: {
    getAntigravityPoolUsage: ({ refresh }) =>
      readHostAntigravityPoolUsage({ refresh: Boolean(refresh) }),
  },
});
