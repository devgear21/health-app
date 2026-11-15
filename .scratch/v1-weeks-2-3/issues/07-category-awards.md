# The brief's seven category awards

Status: done
Blocked by: 01

Spec: `../spec.md`, "Category awards". Glossary: **Category Award**.

Today `src/domain/engagement/category-awards.ts` picks "leaders" by highest current marker score, excludes `score_rank` participants and requires `categoryMinimumEligible` (2). That contradicts the brief.

Do:
- Replace it with the seven awards:
  - VO₂ max, body fat %, waist-to-height, HbA1c and sleep: the largest marker **Progress**
  - Most Improved Overall: rank 1 on Most Improved
  - Highest Current Health Score: rank 1 on Current Health
- Only participants ranked on the relevant board can hold one, and they must have that marker covered for the marker awards. Ties share. No minimum count. No privacy-preset exclusion. Show alias + award name, never a value.
- Show the current holder on each publication, labelled final once the season has ended.
- Remove the "Category leaders" panel and the `categoryMinimumEligible` setting. Keep the four existing badges. Show awards and badges in the home strip and on profiles.

## Comments

2026-11-15: Done.
- `projectCategoryAwards(candidates, progressMode)` gives the seven awards in the brief's order.
  - Marker awards go to the biggest progress under the season's progress formula. Only people ranked on Most Improved can win them, and an award is left out when nobody has positive progress.
  - Most Improved Overall and Highest Current Health go to rank 1 on those boards.
  - Ties share. There is no minimum count and no privacy exclusion. `awardsHeldBy()` lists one person's awards.
- `categoryAwardsForRun()` (server) loads a published run's awards.
- Shown on the leaderboard ("Current holders", or "Final" once the season has ended, with names linking to profiles), in the home strip ("current holder" until the season ends) and on profiles for every preset.
- `categoryMinimumEligible` was removed from the contract and the badge type. Older configurations that still contain it parse fine, because zod drops unknown keys.
- The browser check covered the board awards only. The synthetic seed's traces have no progress figures, so the five marker awards were checked by unit tests.
