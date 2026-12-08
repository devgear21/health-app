import { setTimeout as delay } from "node:timers/promises";

import { runOutboxOnce } from "./outbox-worker";
import { runCalculationOnce } from "./calculation-worker";
import { DAILY_UPDATE_CHECK_MS, runDailyUpdateOnce } from "./daily-update";
import { keepRunning } from "./keep-running";
import { RHR_AVERAGE_CHECK_MS, runRhrAverageOnce } from "./rhr-average";
import { runWhoopPollOnce, WHOOP_POLL_CHECK_MS } from "./whoop-poll";
import { enabledProviders } from "../integrations/marker-source-state";
import { whoopDepsFromEnv } from "../integrations/whoop/connection";
import { deliverSmtpMessage } from "../notifications/smtp";

const pollMs = 1_000;

async function main() {
  let lastDailyCheck = 0;
  let lastWhoopCheck = 0;
  let lastRhrCheck = 0;
  const whoop = whoopDepsFromEnv();
  const wearables = enabledProviders().length > 0;
  for (;;) {
    if (Date.now() - lastDailyCheck >= DAILY_UPDATE_CHECK_MS) {
      lastDailyCheck = Date.now();
      // A failed check is retried at the next interval; deduplication keys make the retry safe.
      await keepRunning("daily_update", () => runDailyUpdateOnce(), "crashed");
    }
    if (whoop && Date.now() - lastWhoopCheck >= WHOOP_POLL_CHECK_MS) {
      lastWhoopCheck = Date.now();
      // Connections are polled one at a time; a failed connection waits for its next turn (see whoopPollPlan).
      await keepRunning("whoop_poll", () => runWhoopPollOnce(whoop), "crashed");
    }
    if (wearables && Date.now() - lastRhrCheck >= RHR_AVERAGE_CHECK_MS) {
      lastRhrCheck = Date.now();
      // Each participant gets at most one average per local day, so an hourly check is cheap and a missed one is harmless.
      await keepRunning("rhr_average", () => runRhrAverageOnce(), "crashed");
    }
    const calculationResult = await keepRunning("calculation", () => runCalculationOnce(), "crashed" as const);
    const outboxResult = await keepRunning("outbox", () => runOutboxOnce({ deliver: deliverSmtpMessage }), "crashed" as const);
    // Back off when idle and after a crash, so a database outage does not spin the loop.
    const resting = (result: string) => result === "idle" || result === "crashed";
    if (resting(calculationResult) && resting(outboxResult)) await delay(pollMs);
  }
}

main().catch(() => {
  // Error details may contain recipient or transport secrets; process supervision
  // records only the non-zero exit and restarts with bounded policy.
  process.exitCode = 1;
});
