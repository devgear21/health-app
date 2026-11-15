# Plain-language wording pass

Status: done

Spec: `../spec.md`, "Wording pass".

Replace jargon on participant-facing screens. Examples found:
- "Provisional" / "Evidence coverage incomplete · N outstanding checks" (`src/app/leaderboard/page.tsx:30`)
- raw "eligible"/"provisional" status words (`src/app/dashboard/page.tsx:45,47`)
- "Immutable history / Published snapshots", "Config" column (`dashboard:49`)
- "{mode} snapshot published" (`dashboard:44`)
- "Scores are rounded only for display; ranks use exact values", "Sufficient eligible coverage" (leaderboard)
- "publication completeness" (`dashboard:40`)
- guidance in `src/domain/dashboard/guidance.ts` ("configured evidence window", "approved method and device")
- badge text in `src/domain/engagement/badges.ts:11`
- `src/app/profile/settings/profile-settings.tsx:249`

Rules:
- Glossary terms that are plain (Ranked, Incomplete, Verified, Self-reported, Season) may appear.
- Snapshot, calculation run, eligible, provisional, immutable, config and coverage never appear on participant screens.
- A Publication shows as "Update" ("Updated 12 Nov").
- Admin and reviewer screens may keep precise terms.

Do this last, after issues 02–07 have changed the screens.

## Comments

2026-11-15: Done. A browser scan of every participant page (home, leaderboard, history, progress, settings, report upload, requests, peer profile) on synthetic data found none of: provisional, eligible, snapshot, calculation, immutable, config, coverage, publication.
- Leaderboard: "Updated <date>" instead of "Published … ranks use exact values". Empty states say "No scores yet" / "No score yet".
- Settings: season status shows dates, "Practice season: results don't count" for simulations, and You: On the board / Not on the board yet / No update yet. Report and sharing copy rewritten.
- Report upload, requests form and landing page reworded.
- Badge explanations and the update email reworded (still no score detail in email).
- `src/domain/dashboard/guidance.ts` deleted (unused since issue 03). The e2e expectation moved from "eligible" to "On the board".
- Admin and reviewer screens keep precise terms.
