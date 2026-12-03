---
status: accepted
---

# Scores come from rolling scoring windows, and the final standings are the last live standings

The original build scored only evidence from a fixed endpoint window at the end of the season, so the boards stayed empty until the last two weeks. The Developer Brief instead wants ranks that move during a season ("↑ 2 positions this month") and says only that measurements near the start establish the baseline; it never mentions an endpoint window. We decided that each marker is scored from a rolling scoring window ending today (14 days by default, 90 days for occasional tests such as HbA1c and laboratory or treadmill VO₂ max), that the live standings are published automatically every day, and that the final standings are simply the live standings on the season's last day. The endpoint window is removed. The baseline window stays fixed.

## Considered options

- **Keep a separate endpoint window, with unofficial live standings beside it.** Rejected: two rules for one score, and a visible jump between the last live board and the final one.
- **Score each marker from its single latest measurement.** Rejected: one lucky reading could move a participant up the board, which the anti-gaming rules exist to stop.

## Consequences

- Evidence rules, including each marker's scoring window length, are part of the scoring configuration, so admins set them before the season and they freeze at season start.
- Evidence that falls out of its scoring window expires and the marker becomes provisional. Participants must be told before and when that happens, or a ranked participant can drop off the board without warning.
- The warning comes seven days ahead for evidence with a window of 30 days or more (HbA1c, laboratory or treadmill VO₂ max), but only three days ahead for shorter windows (amended 1 December 2026). With a 14-day window, someone logging weekly is seven days from expiring the day before every reading, so a week's warning would email them every week while they are on track; three days reaches only someone who has missed a week.
- Each marker has at most one open warning. It follows the expiry date as new readings move it, and sends its one email when raised. It closes when the marker expires (giving way to the expired notice) or is safe again, which means more than three days beyond its warning lead. That gap stops a warning closing and reopening, each time with an email, for someone logging at exactly the required rate.
