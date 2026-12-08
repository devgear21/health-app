import { and, eq, sql, type Column, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/server/db";
import { isActiveMember, membershipOf } from "@/server/db/active-member";
import { memberships, participants, rosterPlaces } from "@/server/db/schema";

const competingPlace = alias(rosterPlaces, "competing_place");
const competingParticipant = alias(participants, "competing_participant");
const competingMembership = alias(memberships, "competing_membership");

/**
 * Whether a participant competes in a season (ADR 0005): competing on its roster, still an active member. Every place
 * that scores or shows a season's boards filters with this rather than taking the whole competition. `seasonId` and
 * `participantId` are the outer query's columns, raw references (sql`p.id`) or a season id.
 */
export function competesIn(seasonId: SQL | Column | string, participantId: SQL | Column): SQL<boolean> {
  const season = typeof seasonId === "string" ? sql`${seasonId}::uuid` : seasonId;
  const place = db.select({ one: sql`1` }).from(competingPlace)
    .innerJoin(competingParticipant, eq(competingParticipant.id, competingPlace.participantId))
    .innerJoin(competingMembership, membershipOf(competingParticipant, competingMembership))
    .where(and(eq(competingPlace.seasonId, season), eq(competingPlace.participantId, participantId), eq(competingPlace.state, "competing"),
      isActiveMember(competingParticipant, competingMembership)));
  return sql<boolean>`exists(${place})`;
}
