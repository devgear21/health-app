import { sql, type Column, type SQL } from "drizzle-orm";

/**
 * Whether a participant competes in a season (ADR 0005): competing on its roster, still an active participant, with an
 * active membership. Every place that scores or shows a season's boards filters with this rather than taking the whole
 * competition. `seasonId` and `participantId` are the outer query's columns, raw references (sql`p.id`) or a season id.
 */
export function competesIn(seasonId: SQL | Column | string, participantId: SQL | Column): SQL<boolean> {
  const season = typeof seasonId === "string" ? sql`${seasonId}::uuid` : seasonId;
  return sql<boolean>`exists(
    select 1 from roster_places competing_place
    join participants competing_participant on competing_participant.id = competing_place.participant_id
    join memberships competing_membership on competing_membership.group_id = competing_participant.group_id and competing_membership.user_id = competing_participant.user_id
    where competing_place.season_id = ${season} and competing_place.participant_id = ${participantId} and competing_place.state = 'competing'
      and competing_participant.participation_status = 'active' and competing_membership.status = 'active'
  )`;
}
