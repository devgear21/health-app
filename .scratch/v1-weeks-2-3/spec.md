# V1 weeks 2–3: finish the brief

Status: ready-for-agent

## Goal

Close the remaining gaps between the app and `req-docs/` (Developer Brief V1 + Core Product Principle note), so a participant can open the app and see within five seconds: my score, my ranking, whether I am improving, and what to improve next (brief §23). This is a private, friends-only competition. The guiding test is fair, fun, simple and low-friction.

Vocabulary follows `GLOSSARY.md` (Ranked, Incomplete, Board, Category Award, Verified, Publication, etc.).

## Decisions

### Ranking coverage (brief §19)
- Ranked = at least **5 of 6** markers, including every **required marker** (VO₂ max by default), each with eligible, comparable baseline and endpoint evidence.
- A missing marker's weight is **shared proportionally** among the participant's covered markers. This applies to Current Health, Improvement and therefore Overall, so each is still out of 100.
- The **same rule applies to all three boards**.
- `minimumMarkers` (default 5) and `requiredMarkers` (default `["vo2"]`) are scoring-configuration settings, not code.
- A ranked participant with fewer than 6 markers is **Incomplete** and shown as "5/6".

### Leaderboard (brief §8, §15)
- **One table**: Rank | Participant | Health | Improvement | Overall, sorted by Overall by default. Tapping the Health or Improvement header re-sorts it, and the rank shown is that board's rank.
- Keep the existing movement indicator (vs previous publication), labelled "since last update".
- Unranked participants go at the bottom, greyed out, with no rank and a plain reason ("needs VO₂ max", "waiting on 2 readings").
- Incomplete participants get a "5/6" chip. Verified indicator: "✓ 4/6 verified".
- Tapping a name opens their peer profile.

### Home screen (brief §14, §23)
Order:
1. Header: photo, alias, season name, days left.
2. **Your score** (= Overall) + rank + movement "since last update", with Current Health and Improvement underneath.
3. One line, **What to improve next**: the marker with the largest `weight × (100 − marker score)`, e.g. "Biggest opportunity: waist-to-height (+6 pts available)".
4. Six marker rows, each showing:
   - current reading
   - marker score
   - change in the reading in its own units since baseline ("37 → 42, +5")
   - contribution to Your score (`split.health × weightedHealth + split.improvement × weightedImprovement`, "+14.2 pts")
   - ✓ if verified
   - a "missing" state for an Incomplete participant's uncovered marker

   The rows add up to the headline. Tapping a row opens the Progress page.
5. A compact strip of awards and badges.
6. A one-line safety note at the bottom.

Moved to a new **History** page: published snapshots table and recent measurements. The status tile and the "why you are not ranked" block become one plain sentence, shown only when relevant.

### Progress page (brief §16)
One block per marker: baseline, current, change, % change, and **additional health points** = `weight × (current marker score − baseline marker score)`. No graphs yet, but each block is laid out so a graph can be added later.

### Peer profile (brief §13, §20)
Shows alias, photo, the three scores, rank and movement, and awards and badges. Marker scores appear if the preset is `marker_scores` or above. Full measurements, using the Progress blocks, appear only for `approved_measurements`. No body weight on peer profiles.

### Verified badge (brief §11)
- Verified = provenance `report_supported` or `verified_import`. Self-reported = `self_reported`.
- **Attaching a lab/medical report file to a measurement marks it report-supported automatically.** No reviewer step. The badge means a report exists, not that someone checked it.
- Per marker ✓ on home, Progress and peer profile. Per participant "✓ N/6 verified" on the leaderboard row.

### Category awards (brief §9)
- The seven awards:
  - Biggest VO₂ Max Improvement (VO₂ max)
  - Biggest Body Composition Improvement (body fat %)
  - Biggest Waist Improvement (waist-to-height)
  - Biggest Metabolic Health Improvement (HbA1c)
  - Best Sleep/Recovery Improvement (sleep)
  - Most Improved Overall (top of Most Improved board)
  - Highest Current Health Score (top of Current Health board)
- "Biggest improvement" = largest **Progress** in that marker, not raw or percentage change.
- Only participants **ranked** on the relevant board can hold one. **Ties share.** No minimum count of eligible participants.
- Shown as **current holder** on every publication, and **final** when the season ends. No leaderboard points.
- Every ranked participant can win, whatever their privacy preset. The award shows the alias and award name, never a value.
- Replaces the existing "Category leaders" (highest current marker score). The four existing badges (verified completion, healthy maintenance, personal best, marker achievement) stay.

### Admin scoring form (brief §4, §5, §7, §17)
- Replaces the raw "Rules JSON" box with fields: marker weights (live check that they total 100%), health/improvement split (total 100%), maintenance credit and progress/max-improvement settings, `minimumMarkers`, `requiredMarkers`, and season dates.
- It saves a **draft** configuration. The existing approve → freeze lifecycle stays, shown as one "Approve & freeze" step for the product owner. A running season's frozen configuration is never edited. Raw JSON goes under "Advanced".
- Out of scope: reference tables / target ranges, accepted methods, badge rules (these stay seeded/code).

### Wording pass (brief §23)
Use glossary terms on screen where they are plain (Ranked, Incomplete, Verified, Self-reported, Season). These never appear on participant screens: snapshot, calculation run, eligible, provisional, immutable, config, coverage. A Publication shows as "Update" ("Updated 12 Nov").

## Deferred (in the docs, deliberately not now)
- Trend graphs (30-day / 90-day / 6-month / 12-month / all-time)
- Editable target ranges
- Streaks
- Wearable integrations (WHOOP / Apple / Garmin)

## Order
1. Coverage
2. Leaderboard table
3. Home screen
4. Verified
5. Progress page
6. Peer profile
7. Awards
8. Admin form
9. Wording pass (alongside the rest, finished last)

Coverage comes first because the others read from it.
