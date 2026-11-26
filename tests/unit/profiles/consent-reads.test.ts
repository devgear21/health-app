import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

type SourceFile = { path: string; source: string };

// The shared tie rule (latest `occurredAt` wins, a withdrawal wins a tie) and the helpers built on it.
const sharedRuleHelpers = /\b(latestConsentDecisions|currentConsentDecisions|healthDataWithdrawnAt)\b/;
// Drizzle selects and joins, the relational query API, and raw SQL.
const consentEventsRead = /\.(?:from|(?:inner|left|right|full)Join)\(\s*(?:\w+\.)?consentEvents\b|\bquery\.consentEvents\b|\b(?:from|join)\s+consent_events\b/i;
// Picking "the newest row" decides consent without the tie rule, even in a file that also uses a helper.
const newestConsentRow = /desc\(\s*(?:\w+\.)?consentEvents\.occurredAt\b|\boccurred_at\s+desc\b/i;

/** Files that read consent rows for a reason other than deciding consent. */
const nonDecisionReads: Record<string, string> = {
  "src/server/services/export-profile.ts": "copies the whole consent history into the participant's data export",
  "src/server/services/data-rights.ts": "collects consent row ids so erasure can delete them",
};

function sourcePaths(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcePaths(path);
    return /\.tsx?$/.test(entry.name) ? [relative(".", path).replaceAll("\\", "/")] : [];
  });
}

const readsConsentEvents = ({ source }: SourceFile) => consentEventsRead.test(source);

/** Paths that decide consent from `consentEvents` rows without the shared rule and are not listed non-decision reads. */
function consentDecidedOutsideSharedRule(files: SourceFile[]) {
  return files.filter((file) => !(file.path in nonDecisionReads) && readsConsentEvents(file)
    && (!sharedRuleHelpers.test(file.source) || newestConsentRow.test(file.source)))
    .map(({ path }) => path);
}

const srcFiles: SourceFile[] = sourcePaths("src").map((path) => ({ path, source: readFileSync(path, "utf8") }));

describe("consent is decided only by the shared rule", () => {
  it("every file that reads consent events passes them through the shared rule or is a listed non-decision read", () => {
    const offenders = consentDecidedOutsideSharedRule(srcFiles);
    expect(offenders, offenders.map((path) =>
      `${path} decides consent from consentEvents without the shared tie rule. Use currentConsentDecisions in `
      + "src/server/services/consent-state.ts (or latestConsentDecisions / healthDataWithdrawnAt) instead of picking a row, "
      + "or, if it reads consent for another reason, add it to nonDecisionReads in this test with that reason.").join("\n")).toEqual([]);
  });

  const oldQuery = `const [consent] = await db.select({ decision: consentEvents.decision }).from(consentEvents)
    .where(eq(consentEvents.participantId, id)).orderBy(desc(consentEvents.occurredAt), desc(consentEvents.createdAt)).limit(1);`;

  it.each([
    ["the old newest-row query", oldQuery],
    ["the old query beside a shared-rule import", `import { currentConsentDecisions } from "@/server/services/consent-state";\n${oldQuery}`],
    ["a Drizzle join", "db.select().from(participants).innerJoin(consentEvents, eq(consentEvents.participantId, participants.id));"],
    ["raw SQL", "db.execute(sql`select decision from consent_events where participant_id = ${id} order by occurred_at desc limit 1`);"],
  ])("flags %s", (_, source) => {
    expect(consentDecidedOutsideSharedRule([{ path: "src/app/measurements/new/page.tsx", source }]))
      .toEqual(["src/app/measurements/new/page.tsx"]);
  });

  it("keeps the allowlist to files that still read consent events", () => {
    const stale = Object.keys(nonDecisionReads).filter((path) => !srcFiles.some((file) => file.path === path && readsConsentEvents(file)));
    expect(stale, "these allowlisted files no longer read consentEvents; remove them from nonDecisionReads").toEqual([]);
  });
});
