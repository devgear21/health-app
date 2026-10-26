import { evaluateLaunchAudit } from "../src/domain/deployment/launch-audit";
import { parseEnvironment } from "../src/domain/deployment/environment";

try {
  const audit = evaluateLaunchAudit(parseEnvironment(process.env));
  console.log(JSON.stringify(audit, null, 2));
  if (!audit.realDataPilotReady || !audit.officialCompetitionReady) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ error: "invalid_launch_environment", detail: error instanceof Error ? error.message.slice(0, 1_000) : "unknown" }));
  process.exitCode = 1;
}
