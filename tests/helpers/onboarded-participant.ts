import { randomUUID } from "node:crypto";

import type pg from "pg";

type Queryable = Pick<pg.Pool, "query">;

// The one place tests create a participant who has finished onboarding. Keep it in step with
// `onboardingStep` (src/domain/profiles/scoring-attributes.ts): if onboarding gains a requirement,
// seed it here, or every signed-in test is redirected to /welcome.
export async function seedOnboardedParticipant(
  db: Queryable,
  input: {
    groupId: string;
    userId: string;
    participantId?: string;
    alias?: string;
    noticeVersion?: string;
  },
) {
  const participantId = input.participantId ?? randomUUID();
  const noticeVersion = input.noticeVersion ?? "draft-test";
  await db.query(
    `insert into participants (id, group_id, user_id, alias, time_zone, privacy_preset)
     values ($1, $2, $3, $4, 'Etc/UTC', 'marker_scores')`,
    [participantId, input.groupId, input.userId, input.alias ?? "Onboarded Participant"],
  );
  await db.query(
    `insert into consent_events (participant_id, actor_id, purpose, notice_version, decision)
     values ($1, $2, 'participation', $3, 'acknowledged'),
            ($1, $2, 'health_data_processing', $3, 'granted')`,
    [participantId, input.userId, noticeVersion],
  );
  await db.query(
    `insert into scoring_profiles (participant_id, version, age_band, reference_category, verified_height_cm, effective_from, created_by)
     values ($1, 1, '30-39', 'Male', 175, '2026-01-01', $2)`,
    [participantId, input.userId],
  );

  return {
    participantId,
    // Removes only what this helper inserted; rows that reference the participant must go first.
    async cleanup() {
      await db.query(`delete from consent_events where participant_id = $1`, [participantId]);
      await db.query(`delete from scoring_profiles where participant_id = $1`, [participantId]);
      await db.query(`delete from participants where id = $1`, [participantId]);
    },
  };
}
