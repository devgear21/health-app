# Friends page, app-bar badge and friend request notices

Status: resolved
Blocked by: 03, 05

Spec: `../spec.md`: "Friends page and app bar", "Notices", user stories 27 and 28.

Do:
- New page `/friends` with Friends and Requests tabs. Friends lists each friend (photo, alias, link to their peer profile, Unfriend). Requests lists incoming requests (Accept, Decline) and sent requests (Cancel).
- A people icon in the app bar (`src/ui/app-bar.tsx`, icon in `src/ui/icons.tsx`) with a badge counting incoming open requests, linking to `/friends`.
- A dashboard notice per incoming open request, with Accept and Decline, built the same way as the roster notice in 03. No email.

## Comments

Resolved on integration branch `friends-rosters` in c4e0dff; review fixes in d16613d..8d0e3a3. (2026-12-08)
