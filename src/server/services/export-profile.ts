import "server-only";

import { and, asc, eq, max } from "drizzle-orm";

import { db } from "@/server/db";
import { auditEvents, badgeAwards, consentEvents, deviceConnections, disputeEvents, disputes, evidenceFiles, evidenceReviews, markerSources, measurements, memberships, participants, scoreSnapshots, scoringProfiles, wearableDailyValues } from "@/server/db/schema";
import { friendsOf, incomingFriendRequests, sentFriendRequests } from "@/server/services/friends";
import { ProfileSettingsError } from "@/server/services/profile-settings";
import { participantRosterPlaces } from "@/server/services/season-roster";

export async function exportOwnProfile(userId: string, correlationId: string, exportedAt = new Date()) {
  return db.transaction(async (tx) => {
    const [profile] = await tx.select({
      id: participants.id,
      groupId: participants.groupId,
      alias: participants.alias,
      timeZone: participants.timeZone,
      privacyPreset: participants.privacyPreset,
      participationStatus: participants.participationStatus,
      photoMediaType: participants.photoMediaType,
      photoByteSize: participants.photoByteSize,
      photoSha256: participants.photoSha256,
      photoUpdatedAt: participants.photoUpdatedAt,
      membershipStatus: memberships.status,
      createdAt: participants.createdAt,
    }).from(participants).innerJoin(memberships, and(
      eq(memberships.groupId, participants.groupId), eq(memberships.userId, participants.userId),
    )).where(eq(participants.userId, userId)).for("update").limit(1);
    if (!profile) throw new ProfileSettingsError("profile_not_found");
    if (profile.membershipStatus !== "active") throw new ProfileSettingsError("inactive_membership");

    const [consents, scoring, measurementRows, reviewRows, snapshotRows, badgeRows, fileRows, disputeRows, disputeEventRows] = await Promise.all([
      tx.select().from(consentEvents).where(eq(consentEvents.participantId, profile.id)).orderBy(asc(consentEvents.occurredAt)),
      tx.select({
        id: scoringProfiles.id,
        version: scoringProfiles.version,
        ageBand: scoringProfiles.ageBand,
        referenceCategory: scoringProfiles.referenceCategory,
        verifiedHeightCm: scoringProfiles.verifiedHeightCm,
        effectiveFrom: scoringProfiles.effectiveFrom,
        effectiveTo: scoringProfiles.effectiveTo,
        correctionOfId: scoringProfiles.correctionOfId,
        createdAt: scoringProfiles.createdAt,
      }).from(scoringProfiles).where(eq(scoringProfiles.participantId, profile.id)).orderBy(asc(scoringProfiles.version)),
      tx.select({
        id: measurements.id,
        marker: measurements.marker,
        source: measurements.source,
        sourceEventId: measurements.sourceEventId,
        originalPayload: measurements.originalPayload,
        originalUnit: measurements.originalUnit,
        normalizedPayload: measurements.normalizedPayload,
        normalizationVersion: measurements.normalizationVersion,
        intakeFlags: measurements.intakeFlags,
        capturedAt: measurements.capturedAt,
        sourceTimeZone: measurements.sourceTimeZone,
        method: measurements.method,
        deviceModel: measurements.deviceModel,
        provenance: measurements.provenance,
        supersedesId: measurements.supersedesId,
        createdAt: measurements.createdAt,
      }).from(measurements).where(eq(measurements.participantId, profile.id)).orderBy(asc(measurements.createdAt)),
      tx.select({
        id: evidenceReviews.id,
        measurementId: evidenceReviews.measurementId,
        decision: evidenceReviews.decision,
        flags: evidenceReviews.flags,
        reason: evidenceReviews.reason,
        createdAt: evidenceReviews.createdAt,
      }).from(evidenceReviews).innerJoin(measurements, eq(measurements.id, evidenceReviews.measurementId))
        .where(eq(measurements.participantId, profile.id)).orderBy(asc(evidenceReviews.createdAt)),
      tx.select().from(scoreSnapshots).where(eq(scoreSnapshots.participantId, profile.id)).orderBy(asc(scoreSnapshots.createdAt)),
      tx.select().from(badgeAwards).where(eq(badgeAwards.participantId, profile.id)).orderBy(asc(badgeAwards.awardedAt)),
      tx.select({
        id: evidenceFiles.id,
        measurementId: evidenceFiles.measurementId,
        fileName: evidenceFiles.originalFileName,
        mediaType: evidenceFiles.mediaType,
        byteSize: evidenceFiles.byteSize,
        sha256: evidenceFiles.sha256,
        state: evidenceFiles.state,
        createdAt: evidenceFiles.createdAt,
      }).from(evidenceFiles).where(eq(evidenceFiles.participantId, profile.id)).orderBy(asc(evidenceFiles.createdAt)),
      tx.select({
        id: disputes.id,
        measurementId: disputes.measurementId,
        kind: disputes.kind,
        subject: disputes.subject,
        description: disputes.description,
        state: disputes.state,
        createdAt: disputes.createdAt,
        resolvedAt: disputes.resolvedAt,
      }).from(disputes).where(eq(disputes.participantId, profile.id)).orderBy(asc(disputes.createdAt)),
      tx.select({
        id: disputeEvents.id,
        disputeId: disputeEvents.disputeId,
        action: disputeEvents.action,
        message: disputeEvents.message,
        createdAt: disputeEvents.createdAt,
      }).from(disputeEvents).innerJoin(disputes, eq(disputes.id, disputeEvents.disputeId))
        .where(eq(disputes.participantId, profile.id)).orderBy(asc(disputeEvents.createdAt)),
    ]);

    // Wearables: the connections without their tokens or ingest token hash, which are credentials rather than data.
    const [connectionRows, sourceRows, dailyValueRows] = await Promise.all([
      tx.select({
        id: deviceConnections.id,
        provider: deviceConnections.provider,
        externalUserId: deviceConnections.externalUserId,
        scopes: deviceConnections.scopes,
        bodyFatCondition: deviceConnections.bodyFatCondition,
        connectedAt: deviceConnections.connectedAt,
        revokedAt: deviceConnections.revokedAt,
        lastSyncedAt: deviceConnections.lastSyncedAt,
      }).from(deviceConnections).where(eq(deviceConnections.participantId, profile.id)).orderBy(asc(deviceConnections.connectedAt)),
      tx.select({ marker: markerSources.marker, connectionId: markerSources.connectionId, updatedAt: markerSources.updatedAt })
        .from(markerSources).where(eq(markerSources.participantId, profile.id)).orderBy(asc(markerSources.marker)),
      tx.select({
        connectionId: wearableDailyValues.connectionId,
        metric: wearableDailyValues.metric,
        localDate: wearableDailyValues.localDate,
        value: wearableDailyValues.value,
        sourceRecordId: wearableDailyValues.sourceRecordId,
        sourcePayload: wearableDailyValues.sourcePayload,
        createdAt: wearableDailyValues.createdAt,
        updatedAt: wearableDailyValues.updatedAt,
      }).from(wearableDailyValues).where(eq(wearableDailyValues.participantId, profile.id)).orderBy(asc(wearableDailyValues.localDate), asc(wearableDailyValues.metric)),
    ]);

    const [rosterRows, friendRows, incomingRows, sentRows] = await Promise.all([
      participantRosterPlaces(profile.id), friendsOf(profile.id), incomingFriendRequests(profile.id), sentFriendRequests(profile.id),
    ]);
    // Other people appear only by alias: no ids, photos or anything else of theirs.
    const rosterPlaces = rosterRows.map((place) => ({
      seasonName: place.seasonName, mode: place.mode, startsOn: place.startsOn, endsOn: place.endsOn, state: place.state, stateChangedAt: place.stateChangedAt,
    }));
    const friends = friendRows.map((friend) => ({ alias: friend.alias, since: friend.since }));
    const friendRequests = {
      incoming: incomingRows.map((request) => ({ alias: request.alias, sentAt: request.sentAt })),
      sent: sentRows.map((request) => ({ alias: request.alias, sentAt: request.sentAt })),
    };

    const [revision] = await tx.select({ value: max(auditEvents.revision) }).from(auditEvents).where(and(
      eq(auditEvents.entityType, "participant"), eq(auditEvents.entityId, profile.id),
    ));
    await tx.insert(auditEvents).values({
      actorId: userId,
      action: "participant.data_exported",
      entityType: "participant",
      entityId: profile.id,
      revision: Number(revision?.value ?? 0) + 1,
      reason: "participant_self_service",
      correlationId,
      metadata: {
        groupId: profile.groupId,
        measurementCount: measurementRows.length,
        reviewCount: reviewRows.length,
        snapshotCount: snapshotRows.length,
        badgeAwardCount: badgeRows.length,
        consentEventCount: consents.length,
        evidenceFileCount: fileRows.length,
        disputeCount: disputeRows.length,
        rosterPlaceCount: rosterPlaces.length,
        friendCount: friends.length,
        openFriendRequestCount: friendRequests.incoming.length + friendRequests.sent.length,
        deviceConnectionCount: connectionRows.length,
        wearableDailyValueCount: dailyValueRows.length,
      },
    });

    return {
      schemaVersion: "health-leaderboard-participant-export-v1",
      exportedAt: exportedAt.toISOString(),
      participant: {
        id: profile.id,
        groupId: profile.groupId,
        alias: profile.alias,
        timeZone: profile.timeZone,
        privacyPreset: profile.privacyPreset,
        participationStatus: profile.participationStatus,
        photo: profile.photoMediaType ? { mediaType: profile.photoMediaType, byteSize: profile.photoByteSize, sha256: profile.photoSha256, updatedAt: profile.photoUpdatedAt } : null,
        createdAt: profile.createdAt,
      },
      consentEvents: consents,
      scoringProfiles: scoring,
      measurements: measurementRows,
      evidenceReviews: reviewRows,
      scoreSnapshots: snapshotRows,
      badgeAwards: badgeRows,
      evidenceFiles: fileRows,
      disputes: disputeRows.map((dispute) => ({
        ...dispute,
        events: disputeEventRows.filter((event) => event.disputeId === dispute.id).map((event) => ({
          id: event.id, action: event.action, message: event.message, createdAt: event.createdAt,
        })),
      })),
      rosterPlaces,
      friends,
      friendRequests,
      deviceConnections: connectionRows,
      markerSources: sourceRows,
      wearableDailyValues: dailyValueRows,
    };
  });
}
