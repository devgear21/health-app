import { setTimeout as delay } from "node:timers/promises";

import { runOutboxOnce } from "./outbox-worker";
import { runCalculationOnce } from "./calculation-worker";
import { DAILY_UPDATE_CHECK_MS, runDailyUpdateOnce } from "./daily-update";
import { deliverSmtpMessage } from "../notifications/smtp";

const pollMs = 1_000;

async function main() {
  let lastDailyCheck = 0;
  for (;;) {
    if (Date.now() - lastDailyCheck >= DAILY_UPDATE_CHECK_MS) {
      lastDailyCheck = Date.now();
      await runDailyUpdateOnce();
    }
    const calculationResult = await runCalculationOnce();
    const outboxResult = await runOutboxOnce({ deliver: deliverSmtpMessage });
    if (calculationResult === "idle" && outboxResult === "idle") await delay(pollMs);
  }
}

main().catch(() => {
  // Error details may contain recipient or transport secrets; process supervision
  // records only the non-zero exit and restarts with bounded policy.
  process.exitCode = 1;
});
