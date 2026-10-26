import { setTimeout as delay } from "node:timers/promises";

import { runOutboxOnce } from "./outbox-worker";
import { runCalculationOnce } from "./calculation-worker";
import { deliverSmtpMessage } from "../notifications/smtp";

const pollMs = 1_000;

async function main() {
  for (;;) {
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
