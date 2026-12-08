# Friend requests and friendships

Status: resolved
Blocked by: 04

Spec: `../spec.md`: "Friends", user stories 21–26 and 29.

Do:
- Migration and schema: friendships (unordered pair, same competition) and friend requests (sender, recipient, state `open`/`accepted`/`declined`/`cancelled`, timestamps). The database enforces at most one open request per pair.
- Pure friendship decision function in `src/domain/` (rules in the spec, including a crossed send accepting the other person's request), with unit tests for every action and refusal.
- Friend service and API routes: send, cancel, accept, decline, unfriend. Only active participants with an active membership in the same competition can take part. Declines and unfriends are never shown to the other person.
- Friend action on each row of the Season Participants view (04) and on the peer profile (`src/app/participants/[participantId]/page.tsx`): Add friend, Requested (with Cancel), Respond (Accept or Decline), or Friends.
- Friendship changes nothing about privacy presets, peer profiles or the boards.

## Comments

Resolved on integration branch `friends-rosters` in 28fde27; review fixes in d16613d..8d0e3a3. (2026-12-08)
