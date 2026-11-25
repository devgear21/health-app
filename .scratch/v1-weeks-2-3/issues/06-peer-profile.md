# Peer profile page

Status: done
Blocked by: 02, 05

Spec: `../spec.md`, "Peer profile".

Today there is no page for viewing another participant. `projectPeerProfile` in `src/domain/profiles/privacy.ts` is unused, and the `approved_measurements` preset has no effect.

Do:
- Add a participant profile page (same competition only) driven by `projectPeerProfile`. It shows alias, photo, the three scores, rank and movement, and awards and badges. Marker scores appear if the preset is ≥ `marker_scores`. Progress blocks appear only for `approved_measurements`. Never show body weight or legal name.
- Link from leaderboard names.

## Comments

2026-11-15: Done, checked in a browser against synthetic data on all three presets.
- `projectPeerProfile()` now takes a `PeerProfileSource` (alias, photo, three scores and ranks, movement, recognitions, marker scores, progress blocks) and stays the only privacy gate. `score_rank` also hides badges about a single marker (e.g. "Sleep achievement"), because they reveal marker-level results. Private scoring attributes and body weight are never in the source.
- `/participants/[participantId]` is limited to the viewer's own competition. Other ids get a 404, the same as ids that don't exist. Your own profile says "This is how other participants see you".
- Leaderboard names link to profiles.
