# Friends and opt-in season rosters

Status: ready-for-agent

Vocabulary follows `GLOSSARY.md` (Roster, Accepting the Season, Awaiting Reply, Competing, Declined, Left, Friend, Friend Request, Participant, Competition, Season, Board, Ranked, Unranked, Privacy Preset, Consent). The core decision is recorded in `docs/adr/0005-opt-in-season-rosters.md`.

## Problem Statement

Every active participant in a competition is automatically in every season. The calculation, the boards, publications, category awards and the results emails all select the whole competition. A friend who wants to sit a season out has to leave the competition entirely, and nobody is ever asked whether they want to compete before they appear on the leaderboard.

Participants also have no way to connect with each other inside the app. They can see one another on the leaderboard and open a peer profile, but there is no list of who is taking part in a season apart from the ranked table, and no notion of friends.

## Solution

Each season gets a **roster**. An admin adds participants to it. Adding someone puts them in **Awaiting Reply** and shows them an in-app notice asking whether they want to compete, with Accept and Decline. Only participants who accept (**Competing**) are scored and appear on the season's boards, as ranked or unranked. Declining moves them to **Declined**; they can still accept until the season ends. A competing participant can leave the season (**Left**); only an admin adding them back, which returns them to Awaiting Reply, can bring them in again. Nobody is ever put on a roster automatically, including people who join the competition mid-season.

A participant who is not competing is absent from that season's boards (not unranked). They can still log measurements, and their dashboard tells them they are not competing.

A new **Season Participants** view lists everyone on a season's roster with their roster state, separate from the leaderboard. From it, participants can send **friend requests**. A **Friends** page shows a participant's friends and their incoming and sent requests. Friendship is purely social: it changes nothing about privacy or scoring.

## User Stories

### Admin: rosters

1. As an admin, I want a roster section on each season's admin page, so that I control who is offered a place.
2. As an admin, I want to tick competition members and add the selected ones, so that I can build a roster quickly.
3. As an admin, I want an "Add everyone" button, so that a season open to all takes one click.
4. As an admin, I want to see each roster member's state (Awaiting Reply, Competing, Declined, Left), so that I know who is in.
5. As an admin, I want to remove anyone from a roster, so that I can correct mistakes; a removed competing participant drops off the boards like someone who left.
6. As an admin, I want to add people to a roster at any time before the season ends, in draft, approved or active seasons, simulation or official.
7. As an admin, I want to add back someone who left, so that they can be asked again.
8. As an admin, I want a season to be able to start with nobody competing, so that I don't have to wait for replies before starting it.

### Participant: accepting a season

9. As a participant added to a roster, I want an in-app notice on my dashboard naming the season and its current dates, with Accept and Decline, so that I choose whether to compete.
10. As a participant, I want the notice to stay until I answer, so that I don't miss it.
11. As a participant who declined, I want to accept later from the Season Participants view, until the season ends.
12. As a participant who accepts after the baseline window, I want the existing late-joiner rules to apply, so that I know why I may be unranked.
13. As a competing participant, I want to leave the season from the Season Participants view after a confirmation, so that I can stop competing without leaving the competition.
14. As a participant not competing in the current season, I want my dashboard to say so and still let me log measurements, so that my readings count in later seasons.
15. As a participant who is removed from a roster, I want any open notice to disappear quietly, with no further message.

### Season Participants view

16. As a participant, I want a Season Participants view listing everyone on the season's roster with their photo, alias and roster state (Declined and Left included), with no scores, so that I can see who is taking part.
17. As a participant, I want to reach it from the leaderboard and from the season card on my dashboard.
18. As a participant not on the roster, I want to open it anyway, so that I can see who is playing.
19. As a participant, I want a season picker for past seasons, so that I can see who took part before.
20. As a participant, I want my own row to show the action my state allows: Accept (Awaiting Reply or Declined) or Leave season (Competing).
21. As a participant, I want each other row to show a friend action: Add friend, Requested, Respond, or Friends.

### Friends

22. As a participant, I want to send a friend request from the Season Participants view or a peer profile.
23. As a participant, I want to cancel a request I sent that is still waiting.
24. As a participant, I want to accept or decline a request I received; a decline ends it without telling the sender.
25. As a participant, I want sending a request to someone who already asked me to simply make us friends.
26. As a participant, I want to unfriend someone without them being told.
27. As a participant, I want a people icon in the app bar with a count of incoming requests, leading to a Friends page with Friends and Requests (incoming and sent) tabs.
28. As a participant, I want a dashboard notice for each incoming request, with Accept and Decline.
29. As a participant, I want my friends to stay my friends across seasons.

### Removal and deletion

30. As a participant who is removed from the competition or has their data deleted, I want my friendships and open requests to go, while past seasons' rosters keep me only under the anonymised "Deleted participant" alias.

## Implementation Decisions

### Roster
- New table for roster places: one row per season and participant, with its state (`awaiting_reply`, `competing`, `declined`, `left`), who added them and when, and when the state last changed. Removal deletes the row (or marks it removed; the implementer chooses, but a removed participant must read as "not on the roster" everywhere). Roster places of past seasons are kept.
- A pure **roster transition** function is the single decision point: given the current state (or none), the actor (admin or the participant themself), the action (add, remove, accept, decline, leave) and whether the season has ended, it returns the new state or a refusal reason. Rules:
  - Admin add: none or Left → Awaiting Reply; any other state refused (already on the roster).
  - Admin remove: any state → not on the roster.
  - Participant accept: Awaiting Reply or Declined → Competing.
  - Participant decline: Awaiting Reply → Declined.
  - Participant leave: Competing → Left.
  - Everything refused once the season has ended.
- A roster service wraps this with authorisation (competition admin for add and remove; the participant themself for accept, decline and leave), audit events like the existing admin actions, and the notice side effects.
- Season date changes never touch roster states.

### Who competes
- Every place that today selects "all active participants in the group" for a season selects the season's competing roster members (who are still active participants with an active membership) instead. Known places: the calculation worker's participant query, the daily update (expiry notices and runs), publication participant counts and results-email recipients, category awards, the leaderboard page and the dashboard standings. The implementer greps for `participation_status` / `participationStatus` to find the rest.
- A participant who is not competing produces no snapshot, so they are absent from the boards rather than unranked.
- The dashboard shows "You're not competing in <season>" (with Accept if their roster state allows it) instead of the standings card when the viewer isn't competing. Measurement entry is unchanged.

### Notices
- Roster invitations and incoming friend requests are shown as dashboard notices with Accept and Decline. Today's `participant_notices` table is built for expiry (non-null `marker` and `expires_on`, `kind in ('warning','expired')`). The implementer either generalises it (nullable marker and expiry date, new kinds, a reference to the roster place or friend request) or derives these notices directly from open roster places and friend requests. Deriving is preferred: the notice then disappears by itself when the place or request changes, with no resolution step.
- No emails for either.

### Friends
- New tables: friendships (an unordered pair of participants in the same competition) and friend requests (sender, recipient, state `open`/`accepted`/`declined`/`cancelled`, timestamps). At most one open request per pair, enforced in the database.
- A pure **friendship decision** function: given the pair's current friendship and open request (if any), the actor and the action (send, cancel, accept, decline, unfriend), it returns the new state or a refusal. Sending when the other person already has an open request to you accepts theirs. Sending to yourself, to someone in another competition, or to a friend is refused.
- Only active participants with an active membership can send or receive. A removed participant's friendships and open requests are deleted.
- Friendship has no effect on privacy presets, peer profile visibility or the boards.

### Season Participants view
- New page at `/seasons/[seasonId]/participants`, open to any active participant of the competition. It defaults to the current season. A picker lists the competition's seasons, active first and then past seasons newest first, with simulation seasons labelled as such. Draft seasons are shown to admins only.
- Rows: photo, alias, roster state, friend action. Sorted Competing, Awaiting Reply, Declined, Left, then by alias. The viewer's own row carries Accept or Leave season (with a confirmation step).
- Linked from the leaderboard page ("See everyone in this season") and from the dashboard season card.

### Friends page and app bar
- New page at `/friends` with Friends and Requests tabs. Requests shows incoming requests (Accept and Decline) and sent requests (Cancel). Friends shows each friend with a link to their peer profile and Unfriend.
- The app bar gains a people icon with a badge counting incoming open requests.
- The peer profile gains the same friend action as the Season Participants view.

### Data rights and backups
- Removing a member (`remove-member`) and executing a deletion (`data-rights`) delete that participant's friendships and friend requests. Their roster places stay; the existing alias anonymisation covers them.
- The participant data export includes their roster places and friendships.
- The new tables are included wherever the backup and restore scripts list tables.

## Testing Decisions

- Good tests check behaviour from the outside of a module: given a state, actor and action, what comes back. They do not check internals.
- **Roster transition function** (new seam): every allowed transition, every refusal (double add, accept after leave, leave when not competing, anything after the season ends), and admin versus self-service actions. Pure, unit tested.
- **Friendship decision function** (new seam): send, cancel, accept, decline, unfriend; crossed requests becoming a friendship; refusals for self, other competition, existing friends, and duplicate open requests. Pure, unit tested.
- **Calculation and boards**: a fixture with competing, awaiting, declined and left participants produces snapshots only for the competing ones, and awards and counts ignore the rest. Prior art: the existing calculation-worker and leaderboard projection tests.
- **Season Participants view ordering and actions**: the row model (state order, own-row action, friend action per relationship) is a pure projection and unit tested.
- Database-touching services (roster service, friend service, removal and deletion clean-up) get integration tests alongside the existing ones (`tests/integration/membership-removal.test.ts`, `data-rights.test.ts`). They need a test database, so on this PC they are checked by hand against the demo data.
- The full local check suite (lint, typecheck, unit tests) must pass; there is no CI.

## Out of Scope

- Friends affecting privacy (a "friends only" preset) or a friends filter on the leaderboard.
- Emails or phone push for roster invitations or friend requests.
- Blocking or reporting another participant.
- Messaging between friends.
- Participants asking to join a season themselves.
- Automatically rostering new competition members.

## Further Notes

- No season is running yet, so no existing season needs migrating. The demo data must put its demo participants on the demo season's roster as Competing (plus at least one Awaiting Reply, one Declined and one Left), and include a few friendships and open requests, so every state can be seen.
