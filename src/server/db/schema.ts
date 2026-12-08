import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";
import type { Provider } from "@/domain/integrations/marker-source";
import type { RosterState } from "@/domain/rosters/transition";

export const lifecycleState = pgEnum("lifecycle_state", ["draft", "approved", "active", "ended", "archived"]);
export const evidenceState = pgEnum("evidence_state", ["eligible", "provisional", "missing", "not_comparable", "outside_scope", "rejected", "superseded"]);
export const provenance = pgEnum("provenance", ["self_reported", "report_supported", "verified_import"]);
export const privacyPreset = pgEnum("privacy_preset", ["score_rank", "marker_scores", "approved_measurements"]);
export const jobState = pgEnum("job_state", ["pending", "running", "completed", "failed"]);
export const outboxState = pgEnum("outbox_state", ["pending", "sent", "failed"]);
export const groupRole = pgEnum("group_role", ["participant", "reviewer", "competition_admin", "product_owner"]);
export const consentPurpose = pgEnum("consent_purpose", ["participation", "health_data_processing", "evidence_files"]);
export const consentDecision = pgEnum("consent_decision", ["acknowledged", "granted", "withdrawn"]);
export const disputeKind = pgEnum("dispute_kind", ["correction_request", "evidence_dispute"]);
export const disputeState = pgEnum("dispute_state", ["open", "responded", "resolved"]);
export const disputeEventAction = pgEnum("dispute_event_action", ["submitted", "responded", "resolved"]);
export const seasonMode = pgEnum("season_mode", ["simulation", "official"]);
export const publicationState = pgEnum("publication_state", ["published", "superseded", "unpublished"]);
export const deletionRequestState = pgEnum("deletion_request_state", ["pending", "resolved"]);
export const deletionRequestOutcome = pgEnum("deletion_request_outcome", ["approved_for_execution", "retained_under_exception", "request_invalid"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

export const groups = pgTable("groups", {
  id: uuid("id").primaryKey().defaultRandom(), name: text("name").notNull(), policyVersion: text("policy_version").notNull(), createdAt: createdAt(),
});

export const memberships = pgTable("memberships", {
  id: uuid("id").notNull().defaultRandom().unique(), groupId: uuid("group_id").notNull().references(() => groups.id), userId: uuid("user_id").notNull().references(() => user.id), status: text("status").notNull().default("active"), createdAt: createdAt(), removedAt: timestamp("removed_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.groupId, t.userId] }), check("membership_status", sql`${t.status} in ('active','removed')`)]);

export const roleGrants = pgTable("role_grants", {
  id: uuid("id").primaryKey().defaultRandom(), groupId: uuid("group_id").notNull().references(() => groups.id), userId: uuid("user_id").notNull().references(() => user.id), role: groupRole("role").notNull(), grantedBy: uuid("granted_by").notNull().references(() => user.id), grantedAt: createdAt(), revokedBy: uuid("revoked_by").references(() => user.id), revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (t) => [index("role_grant_lookup_idx").on(t.groupId, t.userId, t.role), check("role_grant_revocation", sql`(${t.revokedAt} is null and ${t.revokedBy} is null) or (${t.revokedAt} is not null and ${t.revokedBy} is not null)`)]);

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey().defaultRandom(), groupId: uuid("group_id").notNull().references(() => groups.id), recipientEmail: text("recipient_email").notNull(), tokenHash: text("token_hash").notNull().unique(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), issuedBy: uuid("issued_by").notNull().references(() => user.id), revokedAt: timestamp("revoked_at", { withTimezone: true }), revokedBy: uuid("revoked_by").references(() => user.id), acceptedAt: timestamp("accepted_at", { withTimezone: true }), acceptedBy: uuid("accepted_by").references(() => user.id), createdAt: createdAt(),
}, (t) => [
  index("invitation_group_email_idx").on(t.groupId, t.recipientEmail),
  check("invitation_acceptance", sql`(${t.acceptedAt} is null and ${t.acceptedBy} is null) or (${t.acceptedAt} is not null and ${t.acceptedBy} is not null)`),
  check("invitation_revocation", sql`(${t.revokedAt} is null and ${t.revokedBy} is null) or (${t.revokedAt} is not null and ${t.revokedBy} is not null)`),
  check("invitation_terminal_state", sql`${t.acceptedAt} is null or ${t.revokedAt} is null`),
]);

export const participants = pgTable("participants", {
  id: uuid("id").primaryKey().defaultRandom(), groupId: uuid("group_id").notNull().references(() => groups.id), userId: uuid("user_id").unique().references(() => user.id), alias: text("alias").notNull(), timeZone: text("time_zone").notNull(), privacyPreset: privacyPreset("privacy_preset").notNull().default("score_rank"), participationStatus: text("participation_status").notNull().default("active"), photoStorageKey: text("photo_storage_key"), photoMediaType: text("photo_media_type"), photoByteSize: integer("photo_byte_size"), photoSha256: text("photo_sha256"), photoUpdatedAt: timestamp("photo_updated_at", { withTimezone: true }), createdAt: createdAt(),
}, (t) => [unique("participant_group_id").on(t.groupId, t.id), index("participant_group_idx").on(t.groupId)]);

export const consentEvents = pgTable("consent_events", {
  id: uuid("id").primaryKey().defaultRandom(), participantId: uuid("participant_id").notNull().references(() => participants.id), actorId: uuid("actor_id").notNull().references(() => user.id), purpose: consentPurpose("purpose").notNull(), noticeVersion: text("notice_version").notNull(), decision: consentDecision("decision").notNull(), occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(), createdAt: createdAt(),
}, (t) => [index("consent_participant_purpose_time_idx").on(t.participantId, t.purpose, t.occurredAt)]);

export const deletionRequests = pgTable("deletion_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").notNull().references(() => groups.id),
  participantId: uuid("participant_id").notNull().references(() => participants.id),
  requestedBy: uuid("requested_by").notNull().references(() => user.id),
  reason: text("reason").notNull(),
  state: deletionRequestState("state").notNull().default("pending"),
  outcome: deletionRequestOutcome("outcome"),
  resolutionRationale: text("resolution_rationale"),
  resolvedBy: uuid("resolved_by").references(() => user.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  executionPolicyVersion: text("execution_policy_version"),
  executionCorrelationId: uuid("execution_correlation_id").unique(),
  executionSummary: jsonb("execution_summary"),
  executedBy: uuid("executed_by").references(() => user.id),
  executedAt: timestamp("executed_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  index("deletion_request_group_state_idx").on(t.groupId, t.state, t.createdAt),
  uniqueIndex("deletion_request_one_pending_participant").on(t.participantId).where(sql`${t.state} = 'pending'`),
  check("deletion_request_resolution", sql`(${t.state} = 'pending' and ${t.outcome} is null and ${t.resolutionRationale} is null and ${t.resolvedBy} is null and ${t.resolvedAt} is null) or (${t.state} = 'resolved' and ${t.outcome} is not null and ${t.resolutionRationale} is not null and ${t.resolvedBy} is not null and ${t.resolvedAt} is not null)`),
  check("deletion_request_execution", sql`(${t.executedAt} is null and ${t.executedBy} is null and ${t.executionPolicyVersion} is null and ${t.executionCorrelationId} is null and ${t.executionSummary} is null) or (${t.outcome} = 'approved_for_execution' and ${t.executedAt} is not null and ${t.executedBy} is not null and ${t.executionPolicyVersion} is not null and ${t.executionCorrelationId} is not null and ${t.executionSummary} is not null)`),
]);

export const scoringProfiles = pgTable("scoring_profiles", {
  id: uuid("id").primaryKey().defaultRandom(), participantId: uuid("participant_id").notNull().references(() => participants.id), version: integer("version").notNull(), ageBand: text("age_band").notNull(), dateOfBirth: date("date_of_birth"), referenceCategory: text("reference_category").notNull(), verifiedHeightCm: numeric("verified_height_cm", { precision: 8, scale: 3 }).notNull(), effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(), effectiveTo: timestamp("effective_to", { withTimezone: true }), correctionOfId: uuid("correction_of_id"), createdBy: uuid("created_by").notNull().references(() => user.id), createdAt: createdAt(),
}, (t) => [
  unique("scoring_profile_participant_version").on(t.participantId, t.version),
  foreignKey({ columns: [t.correctionOfId], foreignColumns: [t.id], name: "scoring_profile_correction_fk" }),
  index("scoring_profile_effective_idx").on(t.participantId, t.effectiveFrom),
  check("scoring_profile_effective_dates", sql`${t.effectiveTo} is null or ${t.effectiveTo} > ${t.effectiveFrom}`),
  check("scoring_profile_height", sql`${t.verifiedHeightCm} > 0`),
]);

export const scoringConfigs = pgTable("scoring_configs", {
  id: uuid("id").primaryKey().defaultRandom(), groupId: uuid("group_id").notNull().references(() => groups.id), version: text("version").notNull(), state: text("state").notNull().default("draft"), rules: jsonb("rules").notNull(), rationale: text("rationale").notNull(), contentHash: text("content_hash").notNull(), approvals: jsonb("approvals").notNull().default([]), createdAt: createdAt(), frozenAt: timestamp("frozen_at", { withTimezone: true }), effectiveFrom: timestamp("effective_from", { withTimezone: true }),
}, (t) => [
  unique("config_group_version").on(t.groupId, t.version), unique("config_group_hash").on(t.groupId, t.contentHash),
  check("config_state", sql`${t.state} in ('draft','frozen')`),
  check("config_freeze_state", sql`(${t.state} = 'frozen' and ${t.frozenAt} is not null and ${t.effectiveFrom} is not null) or (${t.state} = 'draft' and ${t.frozenAt} is null and ${t.effectiveFrom} is null)`),
]);

export const seasons = pgTable("seasons", {
  id: uuid("id").primaryKey().defaultRandom(), groupId: uuid("group_id").notNull().references(() => groups.id), name: text("name").notNull(), mode: seasonMode("mode").notNull().default("simulation"), startsOn: date("starts_on").notNull(), endsOn: date("ends_on").notNull(), baselineStartsOn: date("baseline_starts_on").notNull(), baselineEndsOn: date("baseline_ends_on").notNull(), state: lifecycleState("state").notNull().default("draft"), configId: uuid("config_id").notNull().references(() => scoringConfigs.id), currentPublicationId: uuid("current_publication_id").references((): AnyPgColumn => publications.id), createdAt: createdAt(), activatedAt: timestamp("activated_at", { withTimezone: true }), endedAt: timestamp("ended_at", { withTimezone: true }),
}, (t) => [
  check("season_dates", sql`${t.endsOn} > ${t.startsOn}`),
  check("season_windows", sql`${t.baselineStartsOn} >= ${t.startsOn} and ${t.baselineEndsOn} >= ${t.baselineStartsOn} and ${t.baselineEndsOn} < ${t.endsOn}`),
  unique("season_group_name").on(t.groupId, t.name),
]);

/** A participant's place on one season's roster (ADR 0005). Removal deletes the row; the audit log keeps the history. */
export const rosterPlaces = pgTable("roster_places", {
  id: uuid("id").primaryKey().defaultRandom(),
  seasonId: uuid("season_id").notNull().references(() => seasons.id),
  participantId: uuid("participant_id").notNull().references(() => participants.id),
  state: text("state").$type<RosterState>().notNull().default("awaiting_reply"),
  addedBy: uuid("added_by").notNull().references(() => user.id),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull(),
  stateChangedAt: timestamp("state_changed_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  unique("roster_place_season_participant").on(t.seasonId, t.participantId),
  index("roster_place_participant_idx").on(t.participantId),
  check("roster_place_state", sql`${t.state} in ('awaiting_reply','competing','declined','left')`),
]);

/**
 * A friendship: an unordered pair of participants, stored low id first so each pair has one row.
 * Both participants must be in the friendship's competition (composite foreign keys on group and participant).
 */
export const friendships = pgTable("friendships", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").notNull().references(() => groups.id),
  participantLowId: uuid("participant_low_id").notNull(),
  participantHighId: uuid("participant_high_id").notNull(),
  createdAt: createdAt(),
}, (t) => [
  unique("friendship_pair").on(t.participantLowId, t.participantHighId),
  index("friendship_high_idx").on(t.participantHighId),
  check("friendship_pair_order", sql`${t.participantLowId} < ${t.participantHighId}`),
  foreignKey({ name: "friendship_low_participant_fk", columns: [t.groupId, t.participantLowId], foreignColumns: [participants.groupId, participants.id] }),
  foreignKey({ name: "friendship_high_participant_fk", columns: [t.groupId, t.participantHighId], foreignColumns: [participants.groupId, participants.id] }),
]);

/** A friend request from one participant to another in the same competition. A pair has at most one open request. */
export const friendRequests = pgTable("friend_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").notNull().references(() => groups.id),
  senderId: uuid("sender_id").notNull(),
  recipientId: uuid("recipient_id").notNull(),
  state: text("state").notNull().default("open"),
  createdAt: createdAt(),
  stateChangedAt: timestamp("state_changed_at", { withTimezone: true }).notNull(),
}, (t) => [
  uniqueIndex("friend_request_open_pair").on(sql`least(${t.senderId}, ${t.recipientId})`, sql`greatest(${t.senderId}, ${t.recipientId})`).where(sql`${t.state} = 'open'`),
  index("friend_request_recipient_idx").on(t.recipientId, t.state),
  index("friend_request_sender_idx").on(t.senderId, t.state),
  check("friend_request_state", sql`${t.state} in ('open','accepted','declined','cancelled')`),
  check("friend_request_not_self", sql`${t.senderId} <> ${t.recipientId}`),
  foreignKey({ name: "friend_request_sender_fk", columns: [t.groupId, t.senderId], foreignColumns: [participants.groupId, participants.id] }),
  foreignKey({ name: "friend_request_recipient_fk", columns: [t.groupId, t.recipientId], foreignColumns: [participants.groupId, participants.id] }),
]);

export const measurements = pgTable("measurements", {
  id: uuid("id").primaryKey().defaultRandom(), groupId: uuid("group_id").notNull().references(() => groups.id), participantId: uuid("participant_id").notNull().references(() => participants.id), marker: text("marker").notNull(), source: text("source").notNull(), sourceEventId: text("source_event_id").notNull(), payloadHash: text("payload_hash").notNull(), originalPayload: jsonb("original_payload").notNull(), originalUnit: text("original_unit").notNull(), normalizedPayload: jsonb("normalized_payload").notNull(), normalizationVersion: text("normalization_version").notNull(), intakeFlags: jsonb("intake_flags").notNull().default([]), capturedAt: timestamp("captured_at", { withTimezone: true }).notNull(), sourceTimeZone: text("source_time_zone"), method: text("method").notNull(), deviceModel: text("device_model"), provenance: provenance("provenance").notNull(), createdBy: uuid("created_by").references(() => user.id), createdByService: text("created_by_service"), idempotencyKey: text("idempotency_key").notNull(), supersedesId: uuid("supersedes_id"), createdAt: createdAt(),
}, (t) => [
  unique("measurement_group_idempotency").on(t.groupId, t.idempotencyKey),
  unique("measurement_source_event").on(t.groupId, t.participantId, t.source, t.sourceEventId),
  unique("measurement_superseded_once").on(t.supersedesId),
  foreignKey({ columns: [t.supersedesId], foreignColumns: [t.id], name: "measurement_supersedes_fk" }),
  index("measurement_participant_marker_time").on(t.participantId, t.marker, t.capturedAt),
  check("measurement_not_self_superseding", sql`${t.supersedesId} is null or ${t.supersedesId} <> ${t.id}`),
  check("measurement_actor_attribution", sql`(${t.createdBy} is not null)::int + (${t.createdByService} is not null)::int = 1`),
]);

/**
 * A participant's Device Connection to one wearable provider (ADR 0006). Disconnecting sets `revokedAt` and clears the
 * credentials; the row stays so earlier Synced Measurements keep their history. At most one live connection per provider.
 */
export const deviceConnections = pgTable("device_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  participantId: uuid("participant_id").notNull().references(() => participants.id),
  provider: text("provider").$type<Provider>().notNull(),
  externalUserId: text("external_user_id"),
  // AES-256-GCM sealed with WEARABLE_TOKEN_KEY (src/server/integrations/token-crypto.ts); never stored in the clear.
  accessTokenCiphertext: text("access_token_ciphertext"),
  refreshTokenCiphertext: text("refresh_token_ciphertext"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  scopes: text("scopes"),
  // SHA-256 of the Apple ingest bearer token; the token itself is shown once and never stored.
  appleIngestTokenHash: text("apple_ingest_token_hash").unique(),
  bodyFatCondition: text("body_fat_condition").notNull().default("other_time"),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  // WHOOP poll bookkeeping (src/domain/integrations/whoop-poll.ts): the last attempt, and an outstanding 30-day pull.
  lastPollAt: timestamp("last_poll_at", { withTimezone: true }),
  backfillRequestedAt: timestamp("backfill_requested_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  unique("device_connection_participant_id").on(t.participantId, t.id),
  uniqueIndex("device_connection_live_provider").on(t.participantId, t.provider).where(sql`${t.revokedAt} is null`),
  uniqueIndex("device_connection_live_external_user").on(t.provider, t.externalUserId).where(sql`${t.revokedAt} is null and ${t.externalUserId} is not null`),
  check("device_connection_provider", sql`${t.provider} in ('whoop','apple_hae')`),
  check("device_connection_body_fat_condition", sql`${t.bodyFatCondition} in ('morning_fasted','other_time')`),
]);

/** A participant's chosen Marker Source. Without a row the default applies (src/domain/integrations/marker-source.ts). */
export const markerSources = pgTable("marker_sources", {
  participantId: uuid("participant_id").notNull(),
  marker: text("marker").notNull(),
  connectionId: uuid("connection_id").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  primaryKey({ columns: [t.participantId, t.marker] }),
  check("marker_source_marker", sql`${t.marker} in ('vo2_max','resting_heart_rate','sleep','body_fat','body_weight')`),
  // The connection must be the same participant's.
  foreignKey({ name: "marker_source_connection_fk", columns: [t.participantId, t.connectionId], foreignColumns: [deviceConnections.participantId, deviceConnections.id] }),
]);

/** Raw per-night wearable values (resting heart rate) that feed a computed measurement. Not scored evidence. */
export const wearableDailyValues = pgTable("wearable_daily_values", {
  id: uuid("id").primaryKey().defaultRandom(),
  participantId: uuid("participant_id").notNull(),
  connectionId: uuid("connection_id").notNull(),
  metric: text("metric").notNull(),
  localDate: date("local_date").notNull(),
  value: numeric("value").notNull(),
  sourceRecordId: text("source_record_id").notNull(),
  sourcePayload: jsonb("source_payload").notNull().default({}),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  unique("wearable_daily_value_night").on(t.connectionId, t.metric, t.localDate),
  index("wearable_daily_value_participant_idx").on(t.participantId, t.metric, t.localDate),
  check("wearable_daily_value_metric", sql`${t.metric} in ('resting_heart_rate')`),
  foreignKey({ name: "wearable_daily_value_connection_fk", columns: [t.participantId, t.connectionId], foreignColumns: [deviceConnections.participantId, deviceConnections.id] }),
]);

export const importBatches = pgTable("import_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").notNull().references(() => groups.id),
  source: text("source").notNull(),
  schemaVersion: text("schema_version").notNull(),
  fileHash: text("file_hash").notNull(),
  state: text("state").notNull().default("processing"),
  totalRows: integer("total_rows").notNull(),
  importedRows: integer("imported_rows").notNull().default(0),
  replayedRows: integer("replayed_rows").notNull().default(0),
  failedRows: integer("failed_rows").notNull().default(0),
  submittedBy: uuid("submitted_by").notNull().references(() => user.id),
  correlationId: uuid("correlation_id").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  unique("import_batch_group_source_hash").on(t.groupId, t.source, t.fileHash),
  index("import_batch_operations_idx").on(t.groupId, t.state, t.createdAt),
  check("import_batch_state", sql`${t.state} in ('processing','completed','completed_with_errors','failed')`),
  check("import_batch_counts", sql`${t.totalRows} >= 0 and ${t.importedRows} >= 0 and ${t.replayedRows} >= 0 and ${t.failedRows} >= 0 and ${t.importedRows} + ${t.replayedRows} + ${t.failedRows} <= ${t.totalRows}`),
]);

export const importRows = pgTable("import_rows", {
  id: uuid("id").primaryKey().defaultRandom(),
  batchId: uuid("batch_id").notNull().references(() => importBatches.id),
  line: integer("line").notNull(),
  sourceEventId: text("source_event_id"),
  state: text("state").notNull(),
  errorCode: text("error_code"),
  measurementId: uuid("measurement_id").references(() => measurements.id),
  createdAt: createdAt(),
}, (t) => [
  unique("import_row_batch_line").on(t.batchId, t.line),
  index("import_row_failure_idx").on(t.batchId, t.state),
  check("import_row_state", sql`${t.state} in ('imported','replayed','failed')`),
  check("import_row_outcome", sql`(${t.state} = 'failed' and ${t.errorCode} is not null and ${t.measurementId} is null) or (${t.state} <> 'failed' and ${t.errorCode} is null and ${t.measurementId} is not null)`),
]);

export const evidenceReviews = pgTable("evidence_reviews", {
  id: uuid("id").primaryKey().defaultRandom(), measurementId: uuid("measurement_id").notNull().references(() => measurements.id), reviewerId: uuid("reviewer_id").notNull().references(() => user.id), decision: evidenceState("decision").notNull(), flags: jsonb("flags").notNull().default([]), reason: text("reason").notNull(), createdAt: createdAt(),
}, (t) => [index("review_measurement_idx").on(t.measurementId, t.createdAt)]);

export const evidenceFiles = pgTable("evidence_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").notNull().references(() => groups.id),
  participantId: uuid("participant_id").notNull().references(() => participants.id),
  measurementId: uuid("measurement_id").references(() => measurements.id),
  storageKey: text("storage_key").notNull().unique(),
  originalFileName: text("original_file_name").notNull(),
  mediaType: text("media_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  sha256: text("sha256").notNull(),
  state: text("state").notNull().default("available"),
  createdBy: uuid("created_by").notNull().references(() => user.id),
  createdAt: createdAt(),
}, (t) => [
  index("evidence_file_participant_idx").on(t.participantId, t.createdAt),
  check("evidence_file_size", sql`${t.byteSize} > 0`),
  check("evidence_file_state", sql`${t.state} in ('available','quarantined','deleted')`),
]);

export const disputes = pgTable("disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").notNull().references(() => groups.id),
  participantId: uuid("participant_id").notNull().references(() => participants.id),
  measurementId: uuid("measurement_id").references(() => measurements.id),
  kind: disputeKind("kind").notNull(),
  subject: text("subject").notNull(),
  description: text("description").notNull(),
  state: disputeState("state").notNull().default("open"),
  createdBy: uuid("created_by").notNull().references(() => user.id),
  createdAt: createdAt(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => [
  index("dispute_group_state_idx").on(t.groupId, t.state, t.createdAt),
  check("dispute_resolution_state", sql`(${t.state} = 'resolved' and ${t.resolvedAt} is not null) or (${t.state} <> 'resolved' and ${t.resolvedAt} is null)`),
]);

export const disputeEvents = pgTable("dispute_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  disputeId: uuid("dispute_id").notNull().references(() => disputes.id),
  actorId: uuid("actor_id").notNull().references(() => user.id),
  action: disputeEventAction("action").notNull(),
  message: text("message").notNull(),
  createdAt: createdAt(),
}, (t) => [index("dispute_event_history_idx").on(t.disputeId, t.createdAt)]);

export const calculationRuns = pgTable("calculation_runs", {
  id: uuid("id").primaryKey().defaultRandom(), seasonId: uuid("season_id").notNull().references(() => seasons.id), inputManifest: jsonb("input_manifest").notNull(), inputHash: text("input_hash").notNull(), configVersion: text("config_version").notNull(), referenceVersion: text("reference_version").notNull(), engineVersion: text("engine_version").notNull(), state: jobState("state").notNull().default("pending"), cutoffAt: timestamp("cutoff_at", { withTimezone: true }).notNull(), idempotencyKey: text("idempotency_key").notNull(), createdAt: createdAt(), completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [unique("run_idempotency").on(t.idempotencyKey), index("run_season_idx").on(t.seasonId, t.createdAt)]);

export const scoreSnapshots = pgTable("score_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(), runId: uuid("run_id").notNull().references(() => calculationRuns.id), participantId: uuid("participant_id").notNull().references(() => participants.id), trace: jsonb("trace").notNull(), healthScore: numeric("health_score", { precision: 50, scale: 24 }), improvementScore: numeric("improvement_score", { precision: 50, scale: 24 }), overallScore: numeric("overall_score", { precision: 50, scale: 24 }), healthRank: integer("health_rank"), improvementRank: integer("improvement_rank"), overallRank: integer("overall_rank"), eligibility: evidenceState("eligibility").notNull(), reasonCodes: jsonb("reason_codes").notNull().default([]), createdAt: createdAt(),
}, (t) => [unique("snapshot_run_participant").on(t.runId, t.participantId)]);

export const publications = pgTable("publications", {
  id: uuid("id").primaryKey().defaultRandom(),
  seasonId: uuid("season_id").notNull().references((): AnyPgColumn => seasons.id),
  runId: uuid("run_id").notNull().references(() => calculationRuns.id),
  sequence: integer("sequence").notNull(),
  state: publicationState("state").notNull().default("published"),
  manifest: jsonb("manifest").notNull(),
  manifestHash: text("manifest_hash").notNull(),
  reason: text("reason").notNull(),
  publishedBy: uuid("published_by").references(() => user.id),
  // Scheduled daily-update publications have no person behind them; they name the service instead.
  publishedByService: text("published_by_service"),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  supersedesId: uuid("supersedes_id"),
  unpublishedBy: uuid("unpublished_by").references(() => user.id),
  unpublishedAt: timestamp("unpublished_at", { withTimezone: true }),
  unpublishReason: text("unpublish_reason"),
  createdAt: createdAt(),
}, (t) => [
  unique("publication_season_sequence").on(t.seasonId, t.sequence),
  unique("publication_run_once").on(t.runId),
  foreignKey({ columns: [t.supersedesId], foreignColumns: [t.id], name: "publication_supersedes_fk" }),
  check("publication_publisher", sql`(${t.publishedBy} is not null)::int + (${t.publishedByService} is not null)::int = 1`),
  check("publication_unpublish_state", sql`(${t.state} = 'unpublished' and ${t.unpublishedAt} is not null and ${t.unpublishedBy} is not null and ${t.unpublishReason} is not null) or (${t.state} <> 'unpublished' and ${t.unpublishedAt} is null and ${t.unpublishedBy} is null and ${t.unpublishReason} is null)`),
]);

export const badgeAwards = pgTable("badge_awards", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull().references(() => calculationRuns.id),
  participantId: uuid("participant_id").notNull().references(() => participants.id),
  badgeKey: text("badge_key").notNull(),
  marker: text("marker").notNull(),
  title: text("title").notNull(),
  explanation: text("explanation").notNull(),
  criteriaVersion: text("criteria_version").notNull(),
  awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  unique("badge_award_run_participant_key_marker").on(t.runId, t.participantId, t.badgeKey, t.marker),
  index("badge_award_participant_idx").on(t.participantId, t.awardedAt),
  check("badge_award_key", sql`${t.badgeKey} in ('verified_completion','healthy_maintenance','personal_best','marker_achievement','weekly_streak')`),
]);

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").primaryKey().defaultRandom(), actorId: uuid("actor_id"), serviceIdentity: text("service_identity"), action: text("action").notNull(), entityType: text("entity_type").notNull(), entityId: uuid("entity_id").notNull(), revision: integer("revision").notNull(), reason: text("reason"), correlationId: uuid("correlation_id").notNull(), metadata: jsonb("metadata").notNull().default({}), createdAt: createdAt(),
}, (t) => [index("audit_entity_idx").on(t.entityType, t.entityId, t.createdAt), unique("audit_entity_revision").on(t.entityType, t.entityId, t.revision)]);

export const authorizationFailures = pgTable("authorization_failures", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").references(() => groups.id),
  userId: uuid("user_id").references(() => user.id),
  action: text("action").notNull(),
  reason: text("reason").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("authorization_failure_operations_idx").on(t.groupId, t.occurredAt),
  check("authorization_failure_reason", sql`${t.reason} in ('unauthenticated','inactive_membership','missing_role')`),
]);

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(), type: text("type").notNull(), payload: jsonb("payload").notNull(), state: jobState("state").notNull().default("pending"), deduplicationKey: text("deduplication_key").notNull().unique(), attempts: integer("attempts").notNull().default(0), availableAt: timestamp("available_at", { withTimezone: true }).defaultNow().notNull(), leasedUntil: timestamp("leased_until", { withTimezone: true }), leaseOwner: uuid("lease_owner"), lastErrorCode: text("last_error_code"), createdAt: createdAt(),
}, (t) => [index("jobs_ready_idx").on(t.state, t.availableAt)]);

export const outbox = pgTable("outbox", {
  id: uuid("id").primaryKey().defaultRandom(), type: text("type").notNull(), recipientEmail: text("recipient_email").notNull(), subject: text("subject").notNull(), textBody: text("text_body").notNull(), state: outboxState("state").notNull().default("pending"), deduplicationKey: text("deduplication_key").notNull().unique(), attempts: integer("attempts").notNull().default(0), availableAt: timestamp("available_at", { withTimezone: true }).defaultNow().notNull(), leasedUntil: timestamp("leased_until", { withTimezone: true }), leaseOwner: uuid("lease_owner"), sentAt: timestamp("sent_at", { withTimezone: true }), lastErrorCode: text("last_error_code"), createdAt: createdAt(),
}, (t) => [index("outbox_ready_idx").on(t.state, t.availableAt)]);

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  key: text("key").primaryKey(), count: integer("count").notNull(), windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [index("rate_limit_expiry_idx").on(t.expiresAt)]);

/** In-app expiry notices: one per participant, marker, expiry date and kind; shown until the participant dismisses it. */
export const participantNotices = pgTable("participant_notices", {
  id: uuid("id").primaryKey().defaultRandom(), participantId: uuid("participant_id").notNull().references(() => participants.id), seasonId: uuid("season_id").notNull().references(() => seasons.id), kind: text("kind").notNull(), marker: text("marker").notNull(), expiresOn: date("expires_on").notNull(), deduplicationKey: text("deduplication_key").notNull().unique(), createdAt: createdAt(), dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  // Set by the daily update when the notice no longer applies (the marker is safe again, or its warning gave way to the expired notice).
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => [index("participant_notice_open_idx").on(t.participantId, t.dismissedAt), check("participant_notice_kind", sql`${t.kind} in ('warning','expired')`)]);
