# Admin panels run off the right edge on a phone

Status: done
Category: bug
Severity: medium
Source: phone test, 2026-12-02 (screenshot `WhatsApp Image 2026-12-02 at 10.02.04 AM (1).jpeg`, iPhone, light theme)

## Report

Reported as "the review readings screen, the text is going out". The screenshot itself shows **Members & invitations** (`/admin/members`), so check both that page and **Review readings** (`/review/evidence`), and any other admin page that uses the same panels.

On `/admin/members` at phone width:

- The Invitations and Members panels are wider than the screen. Their right edge is cut off, along with the count badges (`1`, `2`), the right side of the Email and Expires inputs, and the "Issue invite" button.
- The invitations table (Recipient / Expires / Status) pushes the panel wider instead of scrolling inside `.table-wrap`. A long email such as `name.surname@gmail.com` plus the two-line date is wider than the viewport.
- "Remove" on the member rows touches the cut-off edge.

## Where to look

- `src/app/admin/members/member-admin.tsx`: `.admin-shell` > `.admin-grid` > `.panel` > `.table-wrap` > `table`.
- `src/app/globals.css`: `.panel` has `min-width: 0` and `.admin-grid` uses `minmax(0, 1fr)`, so something higher up (`.admin-shell`, the page wrapper, or the inputs in `.inline-form`) is probably wider than the viewport. Look for a fixed width or min-width, or a missing `min-width: 0` on a flex or grid ancestor.
- The table also needs to stay inside its panel: long emails should wrap (`overflow-wrap: anywhere`) or the table should scroll inside `.table-wrap` instead of stretching the page.

## Done when

- At 375px and 390px wide (iPhone), no admin page or Review readings page scrolls sideways, and every panel, input, button and badge is fully visible.
- A long invite email wraps or scrolls inside the table without widening the panel.

## Comments

2026-12-02: Already fixed by the uncommitted `globals.css` changes on `live-standings`: `min-width: 0` on `.panel`, `label` and inputs, `minmax(0, 1fr)` grid tracks (`.admin-grid`, `.inline-form` and others), and `appearance: none` on date/time inputs (iOS gives `datetime-local` a wide intrinsic width). Checked in WebKit with iPhone 13 emulation, using a copy of `/admin/members` with a long invite email added. Old CSS: the panels reach 514px on a 390px screen, which matches the report. Current CSS: no overflow, and the table fits its wrapper. In Chromium at 390px, `/review/evidence` doesn't overflow either, but the demo queue was empty, so its rows weren't checked. The phone was running a build from before these changes.
