# Live standings and reasons to come back

Status: done

Vocabulary follows `GLOSSARY.md` (Baseline Window, Scoring Window, Evidence Rule, Expired, Live Standings, Final Standings, Streak, Publication, Ranked, Incomplete, Unranked, Provisional). The core decision is recorded in `docs/adr/0004-rolling-scoring-windows-and-live-standings.md`.

## Problem Statement

A participant can only compete at the very end of a season. Their score comes from a fixed endpoint window in the season's last two weeks, so for most of the season nobody has a Current Health Score, nobody is ranked, and the leaderboard is empty. Readings logged mid-season are saved but change nothing. The admin also has to press "Queue calculation" and then "Publish" by hand for anything to update.

This contradicts the Developer Brief, which shows ranks moving during a season ("↑ 2 positions this month"), asks for a historical graph per marker and for rolling 30-day to all-time trends, and, in the Core Product Principle note, expects a participant to open the app and find their leaderboard "already updated without requiring any action", with streaks among the rewards. Without live movement there is little reason to open the app between the start and the end of a season.

## Solution

Scores move all season. Each marker is scored from a rolling **scoring window** that ends today: 14 days by default, or 90 days for occasional tests (HbA1c, and laboratory or treadmill VO₂ max). The usual evidence rules still apply inside the window (three watch VO₂ readings, ten nights of sleep, and so on). The **baseline window** at the start of the season is unchanged and stays fixed.

The **live standings** are published automatically once a day, with no admin action, and show places and ↑/↓ movement against the standings from seven days earlier. They first appear the day after the baseline window closes; until then participants see a "Season starting" checklist of what they still need to record. The separate endpoint window is removed: the **final standings** are the live standings published on the season's last day, and category awards are decided on them.

When a measurement falls out of its scoring window it **expires**: it stays in the history but no longer counts, and the marker becomes provisional until new evidence arrives. The participant is warned seven days before (in the app and by one email) and told on the day (in the app). Others see which marker expired next to the participant's name on the leaderboard, never the value.

Admins can set each marker's **evidence rules** (how many readings, scoring window length, how closely readings must match) in the scoring configuration form before creating a season. They freeze when the season starts.

To give people reasons to come back, participants earn a weekly **streak** badge (never points), and the Progress page gets a graph per marker plus an overall-score graph, with the brief's 30-day, 90-day, 6-month, 12-month and all-time ranges.

## User Stories

### Scoring from rolling windows

1. As a participant, I want my score to update from my recent readings during the season, so that my effort shows up before the season ends.
2. As a participant, I want each marker scored from my last two weeks of readings, so that my score reflects how I am doing now, not how I was months ago.
3. As a participant, I want the usual reading requirements to still apply inside the window (for example three watch VO₂ readings or ten nights of sleep), so that one lucky reading can't move me up the leaderboard.
4. As a participant, I want an HbA1c result to keep counting for 90 days, so that I don't need a blood test every fortnight to stay ranked.
5. As a participant, I want a laboratory or treadmill VO₂ max test to keep counting for 90 days, so that one proper fitness test lasts the season.
6. As a participant, I want a watch VO₂ estimate to need three readings within 14 days, as now, so that watch noise is smoothed out.
7. As a participant, I want my latest qualifying evidence inside the window to be used, so that a newer test replaces an older one.
8. As a participant, I want my improvement measured from my fixed baseline to my current scoring window, so that I can see how far I have come since the season started.
9. As a participant, I want a slow test taken shortly before the season to count as my baseline if it is still inside its window when the baseline window closes, so that I don't need a fresh blood test just to join.
10. As a participant whose baseline and current HbA1c are the same test, I want to still earn the "stayed healthy" credit if I am in the healthy band, so that I am not punished for not retesting.
11. As a participant, I want my baseline and current evidence for a marker to be comparable (same method and device), as now, so that a change reflects real change.
12. As a participant, I want missing evidence never to count as zero, so that a gap doesn't wreck my score.

### Live standings

13. As a participant, I want the leaderboard updated automatically every day, so that I can see where I stand without anyone pressing a button.
14. As a participant, I want to see my place and an arrow showing how many places I have moved this week, so that it feels like a real competition.
15. As a participant, I want the three boards (Overall, Current Health, Most Improved) to move live in the same one table, so that nothing about the table changes except that it's live.
16. As a participant, I want the leaderboard and home screen to say when they were last updated, so that I know how fresh they are.
17. As a participant during the baseline window, I want a "Season starting" screen with a checklist of the readings I still need, so that I know what to do in the first two weeks.
18. As a participant, I want the live standings to appear the day after the baseline window closes, so that I am never ranked against half-finished baselines.
19. As a participant, I want the final standings to be exactly the live standings on the last day, so that there is no surprise jump at the end.
20. As a participant, I want category awards to name the current holder during the season and become final on the last day, so that I can chase them as the season goes.
21. As a participant, I want my personal-best badge to still mean "higher than every earlier update this season", so that it keeps its meaning with daily updates.
22. As a participant, I don't want an email every day the leaderboard updates, so that the app doesn't spam me.

### Expiry

23. As a participant, I want to be warned seven days before a reading stops counting, so that I have time to log a new one.
24. As a participant, I want that warning by email as well as in the app, so that I see it even if I haven't opened the app that week.
25. As a participant, I want the warning email to tell me to sign in without naming the marker or value, so that my health data never sits in my inbox.
26. As a participant, I want an in-app notice on the day a reading expires, so that I understand why my score or rank changed.
27. As a participant, I want an expired reading kept in my history, so that nothing I entered is lost.
28. As a participant, I want to see on my home screen which markers are expiring soon and when, so that I can plan my next test.
29. As a participant, I want a marker to count again as soon as I log enough new evidence, so that dropping off is easy to fix.
30. As a participant looking at the leaderboard, I want to see "HbA1c expired" next to a friend who has dropped a marker, so that I understand why they are 5/6 or unranked.
31. As a participant, I want others to see only which marker expired, never its value, so that my privacy preset is respected.
32. As a participant, I want only one warning per expiring piece of evidence, so that I am not nagged.

### Admin evidence rules

33. As an admin, I want to set, per marker, how many readings are needed, so that the group can decide how strict to be.
34. As an admin, I want to set, per marker, how long its scoring window is in days, so that slow tests and quick readings can be treated differently.
35. As an admin, I want to set how closely readings must match where a marker has such a rule (waist spread), so that I can tune for the group's equipment.
36. As an admin, I want the form to refuse windows outside 7 to 180 days and reading counts below 1, so that I can't set a rule that breaks scoring.
37. As an admin, I want sensible defaults pre-filled (14 days; 90 days for HbA1c and laboratory or treadmill VO₂; today's reading counts), so that I only change what I need.
38. As an admin, I want evidence rules frozen when the season starts, like the rest of the scoring configuration, so that nobody's score changes underneath them.
39. As an admin, I want device and method matching and the medical score holds to stay out of the form, so that a mistaken edit can't enable cheating or score a medical result.
40. As an admin, I want to create a season with just its dates and baseline window, without endpoint dates, so that setting up a season is simpler.
41. As an admin, I want to still be able to run a calculation and withdraw a publication by hand, so that I can fix a bad update.

### Streaks

42. As a participant, I want a streak that counts the consecutive weeks in which I logged at least one reading, so that I am rewarded for keeping going without daily nagging.
43. As a participant, I want the streak to be a badge and never points, so that the competition stays about health, not data entry.
44. As a participant, I want to see my current streak on my home screen, so that I'm motivated not to break it.
45. As a participant, I want a week I haven't finished yet not to break my streak, so that it doesn't reset on Monday morning.

### Graphs

46. As a participant, I want a graph of my readings over time for each marker, so that I can see my trend.
47. As a participant, I want my baseline value marked as a line on each graph, so that I can see how far I am from where I started.
48. As a participant, I want a graph of my overall score over time from the daily updates, so that I can see my progress in the competition.
49. As a participant, I want 30-day, 90-day, 6-month, 12-month and all-time ranges, as the brief lists, so that I can zoom in or out.
50. As a participant, I want expired and superseded readings shown differently from counted ones (or left out), so that the graph matches my score.
51. As a participant, I want a friend's reading graphs visible only if they share their measurements, and only their overall-score graph if they share marker scores, so that privacy presets apply to graphs too.
52. As a participant with no readings for a marker, I want a clear empty state instead of a blank chart, so that I know what to do.

## Implementation Decisions

### Evidence rules (scoring configuration)
- The scoring configuration gains per-marker **evidence rules**, replacing and absorbing today's evidence policy fields where they overlap (body fat minimum count, waist spread, HbA1c timing tolerance). Each marker has: minimum readings, scoring window length in days, and for waist the maximum spread. Sleep mode stays as it is.
- VO₂ max has two windows: one for single tests (laboratory, treadmill), default 90 days, and one for wearable estimates, default 14 days with three readings. Resting heart rate keeps its two routes: a wearable 30-day average counts alone, and manual pulse needs three mornings.
- Defaults: 14 days for every marker; 90 days for HbA1c and single-test VO₂. Minimum readings default to today's rules (sleep 10 nights, body fat 3, waist 2, wearable VO₂ 3, manual heart rate 3 mornings, HbA1c 1).
- Validation: window 7 to 180 days; minimum readings at least 1; sleep minimum readings cannot exceed the sleep window length. Device and method matching and the score holds are not configurable.
- Existing configurations without evidence rules are read with the defaults, so old frozen configurations still validate. The demo data is rebuilt; no real season exists yet.

### Calculation
- The per-participant calculation takes an **as-of date** and the evidence rules instead of a fixed current window. For each marker it selects eligible evidence inside that marker's scoring window ending at the as-of date, applies the marker's evidence rules, and reports expired evidence as a reason when the only qualifying evidence has fallen out of the window.
- Baseline evidence uses the same rules with the as-of date set to the end of the baseline window, so a slow test taken before the season starts counts if it is still inside its window then.
- Comparability between baseline and current evidence, review-by-exception, corrections, consent withdrawal and score holds are unchanged.
- Each marker result reports, for the evidence it used, the date it expires (the earliest date at which the marker would stop qualifying if nothing new arrived). This drives warnings and the home-screen "expiring soon" list.

### Seasons
- Seasons lose the endpoint start and end dates. A season has start, end and a baseline window. Validation keeps the baseline window inside the season.
- Before the baseline window closes, no live standings are published and participants see the "Season starting" checklist (what each marker still needs for a baseline).
- Late entry stays "unranked" for the season.

### Daily update
- A new pure **"what's due"** function is the single decision point for scheduled work. Given the active seasons, each participant's marker expiry dates, the existing publications and notices, and the current time, it returns the calculation runs to queue (one per active season per day, at 02:00 UK time, only after the baseline window has closed, plus a final run on the season's last day) and the notices to create (7-day warnings, expiry-day notices).
- The background worker gains a thin daily trigger that calls this function and carries out its answer using the existing calculation queue and email outbox. Idempotency comes from deduplication keys, so a trigger that fires twice does nothing extra.
- Scheduled runs are published automatically when they complete. Manual "Queue calculation", "Publish" and "Unpublish" remain for admins.
- Scheduled publications do **not** send the existing "results published" email; only the final standings do. Participants are not emailed daily.
- The final standings are the publication from the season's last day; ending the season after that publication marks it final.

### Leaderboard and home screen
- Rank movement compares against the publication from seven days earlier (or the earliest publication if there are fewer than seven days of them), labelled "this week".
- Unranked and Incomplete reasons gain expiry: "HbA1c expired" alongside the existing "needs VO₂ max" style reasons. Only the marker name is shown, never a value.
- The home screen shows the time of the last update, the current streak, and markers expiring in the next seven days with their expiry date.

### Notices
- A participant notice is stored per participant and per expiring piece of evidence, with a kind (warning or expired) and shown in the app until dismissed.
- The warning email is privacy-safe like the existing publication email: it says a reading will stop counting soon and asks the participant to sign in, with no marker name, score or value.

### Streaks
- Streak = consecutive completed weeks (Monday to Sunday, in the participant's time zone) with at least one submitted measurement, plus the current week if it already has one. The current, unfinished week never breaks a streak.
- It is a badge awarded through the existing badge logic, carries no points, and can be switched off in the badge policy like the other badges.

### Graphs
- The progress page logic produces, per marker, the participant's counted readings over the selected range, the baseline value, and the overall-score series from publications. Ranges: 30 days, 90 days, 6 months, 12 months, all time.
- Graphs are drawn as plain SVG with no charting library, consistent with the app's existing look.
- Peer graphs follow the privacy preset: full measurements shows reading graphs; marker scores shows the overall-score graph only; score-only shows none.

### Documentation
- `docs/implementation-summary.md` is updated: the windows section, missing markers, the Brief vs app table (the "moved up this month" row becomes done) and the mock Q&A.

## Testing Decisions

- Good tests check behaviour from the outside of a module: given readings, rules and a date, what marks, reasons and expiry dates come back. They do not check how the evidence was selected internally.
- **Per-participant calculation** (main seam): rolling windows per marker, the 90-day slow tests, wearable VO₂ needing three readings within its window, expiry producing a provisional marker with an expired reason, expiry dates reported correctly, baseline accepting a pre-season slow test, the same test serving as baseline and current and earning maintenance credit, and configured evidence rules overriding defaults. Prior art: the existing participant calculation tests and the Tom worked example, which must keep passing.
- **"What's due" function** (new seam): one run per season per day at 02:00 UK time; nothing before the baseline window closes; a final run on the last day; a 7-day warning and an expiry-day notice, each once; nothing re-queued if already done. Pure function, tested with fixed times. Prior art: the outbox worker tests.
- **Leaderboard builder**: movement against the publication seven days earlier and the fallback when there are fewer; expired-marker reasons with no values; the "Season starting" state. Prior art: the existing leaderboard projection tests.
- **Badges**: weekly streak counting, the current week not breaking it, no points, switchable by policy. Prior art: the existing badge tests.
- **Scoring settings form**: evidence-rule defaults, the 7–180 day and minimum-reading limits, old configurations reading as defaults. Prior art: the existing scoring form and config tests.
- **Progress page logic**: graph series per range, baseline line, superseded and expired readings, peer privacy. Prior art: the existing progress tests.
- **Notifications**: the warning email contains no marker name, score or value. Prior art: the publication notification test.
- The daily trigger and auto-publish touch the database. Integration tests are written alongside the existing ones, but they need a test database, so on this PC they are checked by hand against the rebuilt demo data.

## Out of Scope

- Weekly mini-challenges (offer to the client as a later idea).
- Phone push notifications.
- Wearable and health-platform integrations (WHOOP, Garmin, Apple Health).
- Making device matching or score holds configurable.
- Editing goalposts or reference tables from the admin screen.
- A rolling seasonless model (decision OD-06 resolved in favour of fixed seasons with live standings).
- Moving any real season over; none exists yet.

## Further Notes

- Friends can start their baseline window before this ships: the baseline window works as it does today. The live standings are only needed once the baseline window has closed.
- The demo data must be rebuilt after this ships, and the demo season should be dated so the baseline window has closed and there are at least seven days of publications, so arrows and graphs have something to show.
- This resolves requirements-matrix open decisions OD-06 (fixed seasons, with live standings) and OD-10 (streaks and graphs as reasons to return between measurements).

## Comments

- 2026-11-21: Review fixes (branch `ls-review-fixes`, no migration). Standings history is published + superseded publications, never withdrawn ones (`standingsHistoryStates`, `currentStandings`/`inStandingsHistory` in `src/server/services/standings.ts`), so weekly movement, the season strip, the history page and the overall-score graph have earlier points. Graphs drop rejected and awaiting-review readings; a friend's reading graphs show only this season's readings (plus scored pre-season baselines) and none after health-data consent is withdrawn (`peerGraphReadings`). An ended season still gets its final run if it was ended on or after its last day (up to 14 days later); one ended early gets none. Withdrawing the standings pauses auto-publishing until an admin publishes by hand (`scheduledPublishingPaused`); scheduled runs still calculate. The worker logs a failed task and carries on. Reason codes are count-neutral (e.g. `vo2_minimum_readings`, `sleep_window_exceeded`). One streak rule (`streakSubmissions`: not rejected, not superseded) for home and the calculation. Expiry notices use the published run; simulation warning emails say so. Operations category `stale` is now `expired`. Expired notices use the amber pair; range links are 2.75rem tall. Shared modules: `src/domain/policies/markers.ts` (labels, order, source markers), `src/domain/dates.ts`, `src/server/services/initiator.ts`; the domain `Notice` and `SeasonStart` types. Lint is clean (CommonJS snapshot scripts allowed `require`, `.claude/**` ignored).
- 2026-11-21: Second review fixes (branch `ls-review-fixes-2`, no migration). The profile uses `currentStandings()` and shows movement "this week" like home and the leaderboard; a friend's reading graphs start at the season's `startsOn`. Standings history (`standingsHistory` in `src/domain/leaderboard/projection.ts`) keeps a superseded publication only when an update with a later as-of day replaced it; one replaced on its own as-of day (an admin replacement) is left out, as are withdrawn ones. A superseded reading still counts towards the streak in the week it was submitted; only rejected readings don't. The calculation reads reviews and corrections as at its run's cutoff, via the shared `latestReviewDecision`/`superseded` SQL in `src/server/db/measurement-status.ts`. The waist graph is titled "Waist" (`graphLabels`). Worker failure logs carry the error's name, code and a redacted message (emails, connection credentials and numbers blanked). Home loads independent data in parallel.
