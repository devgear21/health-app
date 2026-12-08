import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { rosterTransition, seasonEndedForRoster, selfRosterReplies, type RosterRefusal, type RosterState, type SelfRosterAction } from "@/domain/rosters/transition";
import { requireActorGroupAction } from "@/server/auth/group-access";
import { db } from "@/server/db";
import { competesIn } from "@/server/db/competing";
import { auditEvents, memberships, participants, rosterPlaces, seasons } from "@/server/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type RosterErrorCode = RosterRefusal | "season_not_found" | "not_a_member";

export class RosterError extends Error {
  constructor(readonly code: RosterErrorCode) {
    super(code);
    this.name = "RosterError";
  }
}

/** The HTTP status a route answers a roster refusal with. */
export function rosterErrorStatus(code: RosterErrorCode): number {
  if (code === "season_not_found") return 404;
  if (code === "admin_only" || code === "participant_only") return 403;
  if (code === "not_a_member") return 400;
  return 409;
}

const addToRosterInput = z.object({
  groupId: z.string().uuid(),
  seasonId: z.string().uuid(),
  participantIds: z.union([z.array(z.string().uuid()).min(1).max(500), z.literal("everyone")]),
  correlationId: z.string().uuid(),
});

/** Active participants of a competition whose membership is still active: the only people a roster can offer a place to. */
function activeMembers(reader: Tx | typeof db, groupId: string) {
  return reader.select({ id: participants.id, alias: participants.alias }).from(participants)
    .innerJoin(memberships, and(eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId)))
    .where(and(eq(participants.groupId, groupId), eq(participants.participationStatus, "active"), eq(memberships.status, "active")));
}

async function lockSeason(tx: Tx, groupId: string, seasonId: string) {
  const [season] = await tx.select({ id: seasons.id, state: seasons.state }).from(seasons)
    .where(and(eq(seasons.id, seasonId), eq(seasons.groupId, groupId))).for("share").limit(1);
  if (!season) throw new RosterError("season_not_found");
  return { ...season, ended: seasonEndedForRoster(season.state) };
}

/**
 * Admin: offers selected members (or every active member not yet on the roster) a place in a season.
 * Each added participant awaits a reply; someone who left is asked again.
 */
export async function addToRoster(actorId: string, rawInput: z.input<typeof addToRosterInput>, now = new Date()) {
  const input = addToRosterInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_members");
  return db.transaction(async (tx) => {
    const season = await lockSeason(tx, input.groupId, input.seasonId);
    const members = await activeMembers(tx, input.groupId);
    const memberIds = new Set(members.map((member) => member.id));
    const existing = new Map((await tx.select({ id: rosterPlaces.id, participantId: rosterPlaces.participantId, state: rosterPlaces.state })
      .from(rosterPlaces).where(eq(rosterPlaces.seasonId, season.id)).for("update"))
      .map((place) => [place.participantId, { id: place.id, state: place.state as RosterState }]));
    const everyone = input.participantIds === "everyone";
    const targets = everyone ? [...memberIds].filter((id) => !existing.has(id)) : [...new Set(input.participantIds)];

    const added: string[] = [];
    for (const participantId of targets) {
      if (!memberIds.has(participantId)) throw new RosterError("not_a_member");
      const place = existing.get(participantId);
      const decision = rosterTransition({ current: place?.state ?? null, actor: "admin", action: "add", seasonEnded: season.ended });
      if (!decision.ok) throw new RosterError(decision.refusal);
      const placeId = place
        ? (await tx.update(rosterPlaces).set({ state: "awaiting_reply", addedBy: actorId, addedAt: now, stateChangedAt: now }).where(eq(rosterPlaces.id, place.id)).returning({ id: rosterPlaces.id }))[0]?.id
        : (await tx.insert(rosterPlaces).values({ seasonId: season.id, participantId, state: "awaiting_reply", addedBy: actorId, addedAt: now, stateChangedAt: now }).returning({ id: rosterPlaces.id }))[0]?.id;
      if (!placeId) throw new Error("Roster place write returned no row");
      await recordRosterEvent(tx, {
        actorId, placeId, action: "roster_place.added", correlationId: input.correlationId,
        reason: everyone ? "admin_added_everyone" : "admin_added_selected",
        metadata: { groupId: input.groupId, seasonId: season.id, participantId, from: place?.state ?? null, to: "awaiting_reply" },
      });
      added.push(participantId);
    }
    return { seasonId: season.id, added };
  });
}

async function recordRosterEvent(tx: Tx, event: { actorId: string; placeId: string; action: string; reason: string; correlationId: string; metadata: Record<string, unknown> }) {
  const previous = await tx.select({ revision: auditEvents.revision }).from(auditEvents)
    .where(and(eq(auditEvents.entityType, "roster_place"), eq(auditEvents.entityId, event.placeId)));
  const revision = previous.reduce((highest, row) => Math.max(highest, row.revision), 0) + 1;
  await tx.insert(auditEvents).values({
    actorId: event.actorId, action: event.action, entityType: "roster_place", entityId: event.placeId, revision,
    reason: event.reason, correlationId: event.correlationId, metadata: event.metadata,
  });
}

const removeFromRosterInput = z.object({
  groupId: z.string().uuid(),
  seasonId: z.string().uuid(),
  participantId: z.string().uuid(),
  correlationId: z.string().uuid(),
});

/** Admin: takes a participant off a season's roster, whatever their state. An open roster notice disappears with the place. */
export async function removeFromRoster(actorId: string, rawInput: z.input<typeof removeFromRosterInput>, now = new Date()) {
  const input = removeFromRosterInput.parse(rawInput);
  await requireActorGroupAction(actorId, input.groupId, "manage_members");
  return db.transaction(async (tx) => {
    const season = await lockSeason(tx, input.groupId, input.seasonId);
    const [place] = await tx.select({ id: rosterPlaces.id, state: rosterPlaces.state }).from(rosterPlaces)
      .where(and(eq(rosterPlaces.seasonId, season.id), eq(rosterPlaces.participantId, input.participantId))).for("update").limit(1);
    const decision = rosterTransition({ current: (place?.state as RosterState | undefined) ?? null, actor: "admin", action: "remove", seasonEnded: season.ended });
    if (!decision.ok || !place) throw new RosterError(decision.ok ? "not_on_roster" : decision.refusal);
    await tx.delete(rosterPlaces).where(eq(rosterPlaces.id, place.id));
    await recordRosterEvent(tx, {
      actorId, placeId: place.id, action: "roster_place.removed", reason: "admin_removed", correlationId: input.correlationId,
      metadata: { groupId: input.groupId, seasonId: season.id, participantId: input.participantId, from: place.state, to: null, at: now.toISOString() },
    });
    return { seasonId: season.id, participantId: input.participantId, previousState: place.state as RosterState };
  });
}

const replyToRosterInput = z.object({
  seasonId: z.string().uuid(),
  action: z.enum(["accept", "decline", "leave"]),
  correlationId: z.string().uuid(),
});

/**
 * The signed-in participant's own reply to their place on a season's roster: accept, decline or leave.
 * Only an active participant with an active membership in the season's competition can reply.
 */
export async function replyToRoster(userId: string, rawInput: z.input<typeof replyToRosterInput>, now = new Date()) {
  const input = replyToRosterInput.parse(rawInput);
  return db.transaction(async (tx) => {
    const [self] = await tx.select({ participantId: participants.id, groupId: participants.groupId, participationStatus: participants.participationStatus, membershipStatus: memberships.status })
      .from(participants)
      .innerJoin(memberships, and(eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId)))
      .innerJoin(seasons, eq(seasons.groupId, participants.groupId))
      .where(and(eq(participants.userId, userId), eq(seasons.id, input.seasonId))).limit(1);
    if (!self) throw new RosterError("season_not_found");
    if (self.participationStatus !== "active" || self.membershipStatus !== "active") throw new RosterError("not_a_member");
    const season = await lockSeason(tx, self.groupId, input.seasonId);
    const [place] = await tx.select({ id: rosterPlaces.id, state: rosterPlaces.state }).from(rosterPlaces)
      .where(and(eq(rosterPlaces.seasonId, season.id), eq(rosterPlaces.participantId, self.participantId))).for("update").limit(1);
    const decision = rosterTransition({ current: (place?.state as RosterState | undefined) ?? null, actor: "self", action: input.action, seasonEnded: season.ended });
    if (!decision.ok || !place || !decision.next) throw new RosterError(decision.ok ? "not_on_roster" : decision.refusal);
    await tx.update(rosterPlaces).set({ state: decision.next, stateChangedAt: now }).where(eq(rosterPlaces.id, place.id));
    await recordRosterEvent(tx, {
      actorId: userId, placeId: place.id, action: `roster_place.${input.action === "accept" ? "accepted" : input.action === "decline" ? "declined" : "left"}`,
      reason: "participant_self_service", correlationId: input.correlationId,
      metadata: { groupId: self.groupId, seasonId: season.id, participantId: self.participantId, from: place.state, to: decision.next },
    });
    return { seasonId: season.id, participantId: self.participantId, state: decision.next };
  });
}

export type RosterMember = { participantId: string; alias: string; hasPhoto: boolean; state: RosterState; addedAt: Date; stateChangedAt: Date };

/** Everyone on a season's roster with their state, in alias order. Removed members keep their (anonymised) row. */
export async function seasonRoster(seasonId: string): Promise<RosterMember[]> {
  const rows = await db.select({ participantId: rosterPlaces.participantId, alias: participants.alias, photoStorageKey: participants.photoStorageKey, state: rosterPlaces.state, addedAt: rosterPlaces.addedAt, stateChangedAt: rosterPlaces.stateChangedAt })
    .from(rosterPlaces).innerJoin(participants, eq(participants.id, rosterPlaces.participantId))
    .where(eq(rosterPlaces.seasonId, seasonId)).orderBy(asc(participants.alias));
  return rows.map(({ photoStorageKey, ...row }) => ({ ...row, hasPhoto: Boolean(photoStorageKey), state: row.state as RosterState }));
}

/**
 * The participants who compete in a season: competing on its roster and still an active participant with an active membership.
 * Every place that scores or shows a season's boards selects these, not the whole competition.
 */
export async function competingParticipantIds(seasonId: string): Promise<string[]> {
  const rows = await db.select({ id: participants.id }).from(participants).where(competesIn(seasonId, participants.id)).orderBy(asc(participants.id));
  return rows.map((row) => row.id);
}

/** The competition's running season (the newest active one), whose roster decides who sees standings before anything is published. */
export async function activeSeason(groupId: string): Promise<{ id: string; name: string } | undefined> {
  const [season] = await db.select({ id: seasons.id, name: seasons.name }).from(seasons)
    .where(and(eq(seasons.groupId, groupId), eq(seasons.state, "active"))).orderBy(desc(seasons.startsOn)).limit(1);
  return season;
}

export type RosterPlace = {
  seasonId: string; seasonName: string; seasonState: "draft" | "approved" | "active" | "ended" | "archived"; mode: "simulation" | "official";
  startsOn: string; endsOn: string; state: RosterState; stateChangedAt: Date;
  /** The season is over, so the place can no longer change. */
  seasonEnded: boolean;
  /** What the participant can do from here: Accept, Decline and/or Leave. */
  replies: SelfRosterAction[];
};

/** A participant's places on season rosters, newest season first, with the replies open to them. */
export async function participantRosterPlaces(participantId: string): Promise<RosterPlace[]> {
  const rows = await db.select({
    seasonId: seasons.id, seasonName: seasons.name, seasonState: seasons.state, mode: seasons.mode, startsOn: seasons.startsOn, endsOn: seasons.endsOn,
    state: rosterPlaces.state, stateChangedAt: rosterPlaces.stateChangedAt,
  }).from(rosterPlaces).innerJoin(seasons, eq(seasons.id, rosterPlaces.seasonId))
    .where(eq(rosterPlaces.participantId, participantId)).orderBy(desc(seasons.startsOn));
  return rows.map((row) => {
    const state = row.state as RosterState;
    const seasonEnded = seasonEndedForRoster(row.seasonState);
    return { ...row, startsOn: String(row.startsOn), endsOn: String(row.endsOn), state, seasonEnded, replies: selfRosterReplies(state, seasonEnded) };
  });
}

/** Active members of the competition who are not on a season's roster: the admin's checklist. */
export async function membersNotOnRoster(groupId: string, seasonId: string): Promise<Array<{ participantId: string; alias: string }>> {
  const onRoster = new Set((await db.select({ id: rosterPlaces.participantId }).from(rosterPlaces).where(eq(rosterPlaces.seasonId, seasonId))).map((row) => row.id));
  const members = await activeMembers(db, groupId).orderBy(asc(participants.alias));
  return members.filter((member) => !onRoster.has(member.id)).map((member) => ({ participantId: member.id, alias: member.alias }));
}

