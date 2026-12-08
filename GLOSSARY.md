# Health Leaderboard

A private, invitation-only competition in which participants earn game scores from a fixed set of health markers over a season. The scores are a research-informed game mechanic, not a clinical assessment.

## Scoring

**Marker**:
One of the health measures that contributes to a score: VO₂ max, waist-to-height ratio, HbA1c, resting heart rate, body fat percentage, and sleep.
_Avoid_: Metric, biomarker, measure

**Marker Score**:
A 0–100 game score for one marker, read off a straight line between that marker's two goalposts.
_Avoid_: Points, rating

**Goalpost**:
One of a marker's two fixed values that set its score line: the full-score goalpost (the healthy level, 100) and the zero goalpost (a very unhealthy level, 0). Values beyond the full-score goalpost earn no extra points. A marker where both too little and too much are unhealthy, such as sleep, has a pair on each side.
_Avoid_: Anchor, threshold, cut-off

**Resting Heart Rate**:
The marker for heart rate at rest, in beats per minute. It replaced blood pressure, which is not recorded at all.
_Avoid_: Pulse, heart rate (alone)

**Score Hold**:
A safety rule that withholds a marker score instead of putting a reading on the goalpost line, because the reading needs a health interpretation rather than points.
_Avoid_: Exclusion, rejection

**Weight**:
A marker's share of the total score. The weights of the active markers sum to 100% and are fixed for the season.

**Current Health Score**:
The weighted sum of a participant's marker scores from the evidence currently inside each marker's scoring window. When a ranked participant is missing a marker, its weight is shared among their other markers so the score is still out of 100.
_Avoid_: Health Score (in prose), fitness score, endpoint score

**Progress**:
How far a marker score moved from baseline towards 100, measured using the protected-gap formula.
_Avoid_: Delta, change score

**Maintenance Credit**:
Fixed improvement credit for a marker where the participant is inside its healthy band at both baseline and now. A high baseline on its own does not qualify.

**Healthy Band**:
The approved range of marker scores that counts as already healthy for a marker, used only to decide maintenance credit.

**Improvement Score**:
The weighted sum, across markers, of the larger of progress and maintenance credit. It is never negative.
_Avoid_: Progress Score, Most Improved Score

**Overall Score**:
The season's headline score: a fixed blend of Current Health Score and Improvement Score (70/30 by default).
_Avoid_: Total, final score

**Body Weight**:
A measurement that is recorded and shown to the participant but is not a marker and never contributes to any score.
_Avoid_: Weight (alone, which means a marker's share of the score)

**Reference Table**:
An approved, versioned table of targets for a marker, keyed by context such as age band and sex category. A participant whose context it does not cover is outside scope, and no target is guessed for them.

## Seasons

**Competition**:
A standing, invitation-only community of participants that runs a sequence of seasons. An invitation binds a person to exactly one competition.
_Avoid_: Group, cohort, league

**Season**:
A fixed-length period within a competition, with a baseline window at the start. Its final standings are its live standings on its last day.

**Baseline Window**:
The period at the start of a season whose evidence sets each participant's starting marker scores. It is fixed for the season.
_Avoid_: Start window, baseline period

**Scoring Window**:
The rolling period of recent evidence that counts towards a marker's score today: by default the last 14 days, or longer for markers measured by occasional tests such as HbA1c. Each marker's length is set by its evidence rule.
_Avoid_: Endpoint window, current window

**Evidence Rule**:
A marker's requirements for scorable evidence: how many measurements, how closely they must match, and how long its scoring window is. Evidence rules are part of the scoring configuration, so they are frozen when the season starts.
_Avoid_: Test requirement, validation rule

**Expired**:
Evidence that has fallen out of its marker's scoring window and no longer counts. It is kept, but the marker becomes provisional until new evidence arrives.
_Avoid_: Stale, deleted

**Expiry Warning**:
The in-app notice, with one email, that a marker's evidence will soon expire: seven days ahead for windows of 30 days or more, three days for shorter ones. A marker has at most one open warning; it closes when the marker expires or is safe again (ADR 0004).
_Avoid_: Reminder, alert

**Scoring Configuration**:
The versioned set of marker weights, score split, formulas and policies that applies to a season. It is frozen when the season starts and never edited afterwards.
_Avoid_: Rules, settings

**Simulation**:
A season run with draft policy for testing and comparison. Its results are never official, and everything that shows them to participants (boards, dashboard, notices) says so.
_Avoid_: Test season, dry run

**Official**:
A season mode whose results count for real. It is only possible once every required policy approval has been recorded.

**Roster**:
An admin's list of the participants offered a place in one season. Only roster members who have accepted the season compete in it; being in the competition alone no longer puts a participant in its seasons.
_Avoid_: Enrolment, entry list, season participants (as the noun for the list)

**Accepting the Season**:
A rostered participant's yes to competing in that season. It is a reply to a roster place, not a Consent.
_Avoid_: Consent, opt-in, enrolling

**Awaiting Reply**:
The roster state of a participant who has been added but has not yet accepted or declined the season.
_Avoid_: Pending, invited

**Competing**:
The roster state of a participant who has accepted the season. Only competing participants appear on its boards, as ranked or unranked.
_Avoid_: Eligible, active, enrolled

**Declined**:
The roster state of a participant who has said no to the season. They can still accept until the season ends.
_Avoid_: Rejected, withdrawn

**Left**:
The roster state of a participant who was competing and chose to stop. Unlike a declined participant, they cannot accept again on their own; only an admin adding them back, which returns them to awaiting reply, can.
_Avoid_: Withdrawn, quit, removed (which means an admin took them off the roster)

## Results

**Board**:
One of a season's leaderboards: Overall, Current Health, or Most Improved. Participants see the three together as columns of one leaderboard, ordered by whichever board they pick.
_Avoid_: Table, ranking (as a noun for the board)

**Ranked**:
A participant is ranked on a board when they have the evidence coverage that board requires and so receive a position on it. Coverage means at least the minimum number of markers (five of six by default), including every required marker (VO₂ max by default), each with eligible baseline evidence and eligible evidence inside its scoring window. The same coverage rule applies to all three boards.
_Avoid_: Eligible, qualified

**Incomplete**:
A ranked participant whose scores cover fewer than all markers. It is shown next to them, for example "5/6".
_Avoid_: Partial, provisional

**Unranked**:
A participant who has no position on a board, together with the reasons why: for example, missing evidence, being outside scope, or joining late. It says nothing about whether they will be ranked later.
_Avoid_: Provisional (for participants), excluded, zero

**Category Award**:
A season recognition for the biggest improvement in one area (VO₂ max, body composition, waist, metabolic health, sleep), for Most Improved Overall, or for the Highest Current Health Score. "Biggest improvement" means the largest progress in that marker, not the largest raw or percentage change. Only ranked participants can hold one, and ties share it. During the season it names the current holder; it becomes final when the season ends. It carries no leaderboard points.
_Avoid_: Category leader, prize

**Calculation Run**:
A single, reproducible evaluation of a season's evidence under its frozen scoring configuration.
_Avoid_: Recalculation, job

**Snapshot**:
One participant's scores, ranks and reasons as produced by a calculation run. It is internal and never edited.
_Avoid_: Using it for what participants see; that is a publication

**Publication**:
A calculation run's results as released to participants: the leaderboard "as of" a date. A later publication can supersede it, but it is never overwritten. Participants see it called an "update".
_Avoid_: Snapshot (participant-facing), release, results

**Live Standings**:
The boards during a season, refreshed by a daily publication, with each participant's movement over the past week.
_Avoid_: Provisional results, interim board

**Final Standings**:
The live standings published on the season's last day. They are what category awards and season results are decided on.
_Avoid_: Endpoint results

**Streak**:
The number of consecutive weeks in which a participant submitted at least one measurement. It earns a badge and never earns points.
_Avoid_: Logging streak, daily streak

## Evidence

**Measurement**:
A single submitted reading for a marker, together with when and how it was captured and who submitted it. It is never edited or deleted.
_Avoid_: Entry, data point, reading (as the noun for the record)

**Correction**:
A new measurement that supersedes an earlier one. The original and its review history are kept.
_Avoid_: Edit, update

**Provenance**:
Where a measurement came from: self-reported, report-supported, or verified import. It describes the source and makes no claim about medical accuracy.
_Avoid_: Verification status, accuracy

**Verified**:
A measurement whose provenance is report-supported or verified import. Every other measurement is Self-reported. Attaching a laboratory or medical report to a measurement makes it report-supported; it says a report exists, not that anyone checked it.
_Avoid_: Approved, checked

**Eligible**:
Evidence that has passed the timing and comparability checks and is neither flagged for review nor rejected by a reviewer, so it may be scored. Only evidence is described this way, never participants.
_Avoid_: Valid, approved

**Provisional**:
Evidence, or a marker score, that cannot be scored yet because something is pending or incomplete. It is never treated as a zero.
_Avoid_: Using it for participants; use Unranked

**Outside Scope**:
Evidence or a participant context that no approved reference table covers. It cannot be scored, and no target is inferred for it.
_Avoid_: Unsupported, invalid

**Comparable**:
Two measurements of a marker are comparable when they share method, device, unit basis, profile and reference context, so a change between them reflects real change.

**Evidence Review**:
A reviewer's reasoned decision about a measurement. Reviews are only ever added, never changed.

**Device Connection**:
A participant's permission for the app to receive their measurements from one wearable provider, such as WHOOP or Apple Health. It can be connected or disconnected; disconnecting stops new **Synced Measurements** and keeps the ones already received.
_Avoid_: Integration (for one participant's link), wearable account, sync

**Synced Measurement**:
A **Measurement** that arrived through a **Device Connection** rather than being typed in or imported from a file. Apart from its source it is an ordinary measurement and can be corrected.
_Avoid_: Auto reading, wearable entry

**Marker Source**:
The **Device Connection** a participant has chosen to supply a marker. Synced measurements for that marker from any other connection are ignored, which keeps the marker **Comparable**. Manual entry is always still allowed.
_Avoid_: Owner, primary device

## People and privacy

**Participant**:
A person taking part in a competition, identified on leaderboards only by their alias.
_Avoid_: User, player, member (when meaning a competitor)

**Alias**:
The name a participant chooses to appear under on shared leaderboards, in place of their legal name.
_Avoid_: Username, display name

**Friend**:
Another participant in the same competition with whom a participant has a mutual, accepted friendship. It lasts across seasons and is purely social: it changes nothing about what either can see or how anyone is scored.
_Avoid_: Follower, connection, buddy

**Friend Request**:
One participant's open offer of friendship to another in the same competition. The recipient accepts or declines it and the sender may cancel it; a declined request simply ends, without telling the sender. A pair has at most one open request at a time.
_Avoid_: Invite, follow

**Reviewer**:
A role that may inspect evidence and decide on its eligibility.

**Privacy Preset**:
A participant's choice of how much peers can see: score and rank only; marker scores too; or their full approved measurements.
_Avoid_: Visibility setting, sharing level

**Consent**:
A participant's recorded decision on one purpose: participation, health-data processing, or evidence files. It can be withdrawn.

**Dispute**:
A participant's formal challenge to a measurement or review decision, or their request to correct one.
_Avoid_: Complaint, appeal
