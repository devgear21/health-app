# Coding standards

Judgement-call rules that code review enforces. If a lint rule or a test can enforce a rule, it belongs there, not here.

## Peers see exactly what each privacy preset promises

Any screen that shows other participants shows what each person's privacy preset promises: never more, and it never drops anything the preset promises.

**Why:** friends choose their preset on the strength of what the settings and landing pages say. Showing more breaks their trust. Showing less breaks a promise the app made to everyone else.

**Defined in:** `projectPeerProfile` in `src/domain/profiles/privacy.ts`. The settings copy that makes the promise is in `src/app/profile/settings/profile-settings.tsx`.

## Tied players are level

When a comparison involves rank, tied players are level. A tied player is never shown as ahead of or behind the viewer, for example "0.0 points behind Sam".

**Why:** a tie shares a rank, so calling one of the tied players ahead invents an order that the scores don't support.

**Defined in:** `rankCompetition` in `src/domain/scoring/ranking.ts` (equal scores share a rank). The dashboard's neighbour lookup in `src/app/dashboard/page.tsx` is an example of this rule.
