import { and, desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { latestConsentDecisions } from "@/domain/profiles/consent";
import { onboardingStep } from "@/domain/profiles/scoring-attributes";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { consentEvents, groups, memberships, participants, scoringProfiles } from "@/server/db/schema";

import { WelcomeFlow } from "./welcome-flow";

export default async function WelcomePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const [participant] = await db.select({ id: participants.id, alias: participants.alias, groupName: groups.name })
    .from(participants).innerJoin(groups, eq(groups.id, participants.groupId))
    .innerJoin(memberships, and(eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId), eq(memberships.status, "active")))
    .where(eq(participants.userId, session.user.id)).limit(1);
  if (!participant) redirect("/profile/settings");
  const [events, profiles] = await Promise.all([
    db.select({ purpose: consentEvents.purpose, decision: consentEvents.decision, occurredAt: consentEvents.occurredAt }).from(consentEvents).where(eq(consentEvents.participantId, participant.id)),
    db.select({ id: scoringProfiles.id }).from(scoringProfiles).where(eq(scoringProfiles.participantId, participant.id)).orderBy(desc(scoringProfiles.version)).limit(1),
  ]);
  const step = onboardingStep({ decisions: latestConsentDecisions(events), hasScoringProfile: profiles.length > 0 });
  if (step === "complete") redirect("/dashboard");
  return <WelcomeFlow alias={participant.alias} groupName={participant.groupName} initialStep={step} />;
}
