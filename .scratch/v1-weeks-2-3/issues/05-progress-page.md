# Per-marker Progress page

Status: done
Blocked by: 01

Spec: `../spec.md`, "Progress page".

Do:
- Add a `/progress` page with one block per marker: baseline reading, current reading, change, % change, and additional health points = `weight × (current marker score − baseline marker score)`. Use the shared (effective) weight for Incomplete participants.
- Show the ✓ verified state per reading (after issue 04).
- No graphs. Lay out each block so a graph can be added later.
- Build the block as a reusable component for the peer profile (issue 06).

## Comments

2026-11-15: Done.
- `src/domain/dashboard/progress.ts`: `buildProgressBlocks()` gives baseline/current readings, change, % change ("+13.5%", per part for blood pressure) and health points = applied weight × (current − baseline marker score) / 100, negative when points were lost.
- `/progress` page. `src/app/progress/progress-blocks.tsx` is the reusable `ProgressBlocks` for the peer profile (issue 06). Each block has an anchor, so home rows jump to it.
- The layout was checked in a browser. The synthetic seed's snapshots aren't engine-produced (no readings or baseline scores), so the numbers were only checked by unit tests.
