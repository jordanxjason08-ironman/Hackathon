import { loadEnvConfig } from "@next/env";
import { runMaintenance } from "../src/lib/maintenance";
import { RefreshBusyError } from "../src/lib/refresh-lock";

loadEnvConfig(process.cwd());
const flags = new Set(process.argv.slice(2));
const allowed = ["--refresh-now", "--cleanup-only", "--disable-automatic"];
if ([...flags].some(flag => !allowed.includes(flag)) || (flags.has("--refresh-now") && flags.has("--cleanup-only"))) {
  console.error("维护参数无效；仅支持 --refresh-now、--cleanup-only、--disable-automatic。");
  process.exitCode = 2;
} else {
  runMaintenance({
    forceRefresh: flags.has("--refresh-now"), cleanupOnly: flags.has("--cleanup-only") || flags.has("--disable-automatic"),
    automaticUpdates: flags.has("--disable-automatic") ? false : process.env.HACKATHON_AUTO_UPDATES === "1" ? true : undefined,
  }, message => console.log(message))
    .then(async result => {
      console.log(JSON.stringify({ completedAt: new Date().toISOString(), ...result }));
      if (!flags.has("--disable-automatic")) {
        // A transient search-engine error must not invalidate a successful data refresh.
        try {
          const { submitUpdates } = await import("../src/lib/indexnow");
          const state = await submitUpdates();
          if (state.status !== "disabled") console.log(JSON.stringify({ indexNow: state }));
        } catch (error) {
          console.warn("赛事清单已保存，索引通知将在下次维护时重试。", error instanceof Error ? error.message : "");
        }
      }
    })
    .catch(error => {
      console.error(JSON.stringify({ failedAt: new Date().toISOString(), message: error instanceof Error ? error.message : "维护未完成，请检查服务器日志。" }));
      process.exitCode = error instanceof RefreshBusyError ? 75 : 1;
    });
}
