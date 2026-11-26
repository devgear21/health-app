# Code review has written standards to check against

Status: done
Category: enhancement
Severity: medium
Source: retro of the live-standings session, 2026-11-25

## Report

The repo has no `CODING_STANDARDS.md`, so `/code-review`'s Standards axis has nothing to apply. Two findings in the live-standings review were judgement calls that no linter can catch:

- The leaderboard rewrite dropped the marker scores of participants whose privacy setting shares them, while the landing page still promised them.
- A player tied on rank was treated as ahead of the viewer ("0.0 points behind Sam").

## Agent Brief

**Category:** enhancement
**Summary:** A short `CODING_STANDARDS.md` at the repo root holds the judgement-call rules review enforces. Mechanical rules become checks instead (see issues 03 and 04).

**Desired behavior:**
- Starts with two rules:
  - Any screen that lists other participants shows exactly what each person's privacy setting promises: never more, and nothing it promises is dropped.
  - Rank comparisons treat tied players as level, never as ahead or behind.
- Each rule has one line on why, and a pointer to the code that defines the concept (privacy presets, ranking).
- `AGENTS.md` does not grow; review reads the file, implementation does not need to.

**Acceptance criteria:**
- [x] The file exists with those two rules.
- [x] The maintainer has confirmed the wording (hence `ready-for-human`).

**Out of scope:**
- Rules a lint rule or test can enforce.

## Comments

`CODING_STANDARDS.md` holds the two rules, each with a line on why and pointers to `projectPeerProfile` and `rankCompetition`. The maintainer approved the wording on 2026-11-26. `AGENTS.md` is unchanged.
