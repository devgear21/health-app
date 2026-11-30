# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A small, invited group of friends taking part in a private health competition. They open the app mostly on their phones, to add a reading, see their score, and check where they stand against each other. One of them is the owner/administrator, who also runs seasons, publishes score updates, invites members and handles reviews and disputes.

## Product Purpose

A private, invite-only game: each participant enters six health readings (VO₂ max, waist-to-height, HbA1c, blood pressure, body fat, sleep) and is ranked over a season on current health plus improvement. Success is friends signing up, entering their baseline readings without friction, and coming back to see the board move.

## Positioning

Scores reward both being healthy and getting healthier, so someone starting from behind can still win. It is a game score from readings, not medical advice, and it is never a public product: every account starts from an invitation.

## Operating Context

- Phone-first use; laptops are secondary.
- Readings are self-entered, optionally backed by an attached report or an import; backed readings show as verified.
- Scores change only when the administrator publishes an update, so screens show the latest published state and when it was updated.
- Each participant chooses what friends can see: score and rank only, marker scores, or readings too.
- Requirements source: `req-docs/` (Developer Brief V1 and the Core Product Principle note).

## Capabilities and Constraints

- Six markers; ranking needs 5 of 6 with VO₂ max required. Body weight is recorded but unscored.
- One leaderboard table sortable by Overall, Current health, Improvement; rank movement since the last update.
- Home shows score, rank, per-marker readings and points, and the next best thing to improve.
- Progress page, peer profiles, badges and seven category awards.
- Admin and reviewer screens: members and invitations, seasons and scoring configuration, imports, evidence review by exception, disputes, data rights, operations.
- Terminology is fixed by `GLOSSARY.md`; participant screens use plain language.
- Next.js app with a single global stylesheet; no component library.

## Brand Commitments

- Product name: Health Leaderboard.
- Layout reference (2026-11-23): the owner's own prototype (`second-half-prototype (1).html`); its "Second Half" name, device connections and theme toggle are not used.
- Visual reference made binding by the owner (2026-11-27): Nixtio's "Longevity & Biological Age Tracking Mobile App" (Dribbble 27883915). Dark graphite, smoked glass, warm copper light, Manrope; sleek and minimal, nothing soft or playful. Layout, features and navigation stay as built.
- The home screen's hero is the participant's own face between the friends just above and below them on the board, with the gap to the next place as the heading.

## Evidence on Hand

- Synthetic season data seeded through the real engine (`pnpm db:seed:synthetic`).
- Participant profile photos where uploaded.
- No testimonials, customers, press or benchmarks exist, and none may be invented.

## Product Principles

- Low friction over governance: entering a reading should be quick and obvious.
- A game among friends: standings and movement are the reward, never a health verdict.
- The participant controls what others see.
- Say what a number is and when it was last updated.

## Accessibility & Inclusion

No formal standard was set. Text and controls must stay readable on the dark glass surfaces and the copper feature gradient.
