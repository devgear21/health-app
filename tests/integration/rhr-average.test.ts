import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addDays } from "@/domain/dates";

const run = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;

run.sequential("resting heart rate 30-day average", () => {
  const pool = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL! });
  const groupId = randomUUID();
  const userId = randomUUID();
  const participantId = randomUUID();
  const whoopId = randomUUID();
  const appleId = randomUUID();
  // 11:00 in Asia/Karachi on 2026-12-10.
  const day1 = new Date("2026-12-10T06:00:00Z");
  const later = (days: number) => new Date(day1.getTime() + days * 86_400_000);

  /** One night per date from `from` for `count` days, all at `value`. */
  const seedNights = async (connectionId: string, from: string, count: number, value: string) => {
    for (let index = 0; index < count; index += 1) {
      const date = addDays(from, index);
      await pool.query(
        `insert into wearable_daily_values (participant_id, connection_id, metric, local_date, value, source_record_id) values ($1, $2, 'resting_heart_rate', $3, $4, $5)
         on conflict (connection_id, metric, local_date) do update set value = excluded.value`,
        [participantId, connectionId, date, value, `night:${connectionId}:${date}`],
      );
    }
  };
  const averages = async () => (await pool.query(
    `select source, source_event_id, original_payload->>'value' as value, method, device_model, provenance, created_by_service, captured_at
     from measurements where participant_id = $1 and marker = 'resting_heart_rate' order by created_at`,
    [participantId],
  )).rows;

  beforeAll(async () => {
    await pool.query(`insert into "user" (id, name, email, email_verified) values ($1, 'Synthetic RHR', $2, true)`, [userId, `rhr-${randomUUID()}@example.invalid`]);
    await pool.query(`insert into groups (id, name, policy_version) values ($1, 'RHR Test', 'draft-test')`, [groupId]);
    await pool.query(`insert into memberships (group_id, user_id) values ($1, $2)`, [groupId, userId]);
    await pool.query(`insert into participants (id, group_id, user_id, alias, time_zone) values ($1, $2, $3, 'Synthetic RHR', 'Asia/Karachi')`, [participantId, groupId, userId]);
    await pool.query(`insert into consent_events (participant_id, actor_id, purpose, notice_version, decision) values ($1, $2, 'health_data_processing', 'draft-test', 'granted')`, [participantId, userId]);
    await pool.query(
      `insert into device_connections (id, participant_id, provider, external_user_id, connected_at) values ($1, $3, 'whoop', $4, now()), ($2, $3, 'apple_hae', null, now())`,
      [whoopId, appleId, participantId, `whoop-${randomUUID()}`],
    );
    // WHOOP: 20 nights up to the night before day 1. Apple: 25 nights at a different value. Neither has tonight's night.
    await seedNights(whoopId, "2026-11-20", 20, "50");
    await seedNights(appleId, "2026-11-15", 25, "70");
  });

  afterAll(async () => {
    await pool.query(`delete from audit_events where metadata->>'groupId' = $1`, [groupId]);
    await pool.query(`delete from measurements where group_id = $1`, [groupId]);
    await pool.query(`delete from wearable_daily_values where participant_id = $1`, [participantId]);
    await pool.query(`delete from marker_sources where participant_id = $1`, [participantId]);
    await pool.query(`delete from device_connections where participant_id = $1`, [participantId]);
    await pool.query(`delete from consent_events where participant_id = $1`, [participantId]);
    await pool.query(`delete from participants where id = $1`, [participantId]);
    await pool.query(`delete from memberships where group_id = $1`, [groupId]);
    await pool.query(`delete from groups where id = $1`, [groupId]);
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  it("submits one Wearable 30-day average from the Marker Source's nights only, without marking the connection synced", async () => {
    const { runRhrAverageOnce } = await import("@/server/jobs/rhr-average");
    await runRhrAverageOnce(day1);
    expect(await averages()).toEqual([expect.objectContaining({
      source: "whoop", source_event_id: `whoop:rhr30:${participantId}:2026-12-10`, value: "50", method: "Wearable 30-day average",
      device_model: "WHOOP", provenance: "verified_import", created_by_service: "integration:whoop", captured_at: day1,
    })]);
    const { rows } = await pool.query(`select last_synced_at from device_connections where id = $1`, [whoopId]);
    expect(rows[0].last_synced_at).toBeNull();
  });

  it("submits at most once a local day", async () => {
    const { runRhrAverageOnce } = await import("@/server/jobs/rhr-average");
    await pool.query(`update wearable_daily_values set value = 60 where connection_id = $1 and local_date = '2026-12-09'`, [whoopId]);
    await runRhrAverageOnce(new Date(day1.getTime() + 3 * 3_600_000));
    expect(await averages()).toHaveLength(1);
  });

  it("skips a day whose average is unchanged and submits the next change", async () => {
    const { runRhrAverageOnce } = await import("@/server/jobs/rhr-average");
    await pool.query(`update wearable_daily_values set value = 50 where connection_id = $1 and local_date = '2026-12-09'`, [whoopId]);
    await seedNights(whoopId, "2026-12-10", 1, "50");
    await runRhrAverageOnce(later(1));
    expect(await averages()).toHaveLength(1);

    await seedNights(whoopId, "2026-12-11", 1, "71");
    await runRhrAverageOnce(later(2));
    // 21 nights at 50 and one at 71: 1121 / 22 = 50.95… → 51.0.
    expect((await averages()).map((row) => [row.source_event_id, row.value])).toEqual([
      [`whoop:rhr30:${participantId}:2026-12-10`, "50"],
      [`whoop:rhr30:${participantId}:2026-12-12`, "51"],
    ]);
  });

  it("switches to the new Marker Source's nights when the participant moves the marker", async () => {
    const { runRhrAverageOnce } = await import("@/server/jobs/rhr-average");
    await pool.query(`insert into marker_sources (participant_id, marker, connection_id) values ($1, 'resting_heart_rate', $2)`, [participantId, appleId]);
    // On 2026-12-13 all 25 of Apple's nights (2026-11-15 to 2026-12-09) are in the window.
    await runRhrAverageOnce(later(3));
    expect((await averages()).at(-1)).toEqual(expect.objectContaining({
      source: "apple_hae", source_event_id: `apple_hae:rhr30:${participantId}:2026-12-13`, value: "70", device_model: "Apple Watch", provenance: "self_reported",
    }));
  });

  it("submits nothing while health-data consent is withdrawn", async () => {
    const { runRhrAverageOnce } = await import("@/server/jobs/rhr-average");
    await pool.query(`insert into consent_events (participant_id, actor_id, purpose, notice_version, decision) values ($1, $2, 'health_data_processing', 'draft-test', 'withdrawn')`, [participantId, userId]);
    await pool.query(`delete from marker_sources where participant_id = $1`, [participantId]);
    const before = (await averages()).length;
    expect(await runRhrAverageOnce(later(4))).toMatchObject({ failed: 0 });
    expect(await averages()).toHaveLength(before);
  });
});
