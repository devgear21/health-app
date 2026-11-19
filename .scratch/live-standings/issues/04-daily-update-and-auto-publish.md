# Daily update: "what's due" and auto-publish

Status: ready-for-agent
Blocked by: 03

Spec: `../spec.md` — "Daily update", user stories 13, 18, 19, 22, 41, and the "what's due" bullet under "Testing Decisions".

Do:
- New pure "what's due" function returning the calculation runs to queue: one per active season per day at 02:00 UK time, only after the baseline window has closed, plus a final run on the season's last day; nothing already queued/done. Tested with fixed times.
- Thin daily trigger in the background worker (`src/server/jobs/worker.ts`) that calls it and acts via the existing calculation queue; idempotent via deduplication keys.
- Scheduled runs auto-publish on completion without the "results published" email; only the final standings send it. Ending the season after the last-day publication marks it final. Manual queue/publish/unpublish stay.
- Category awards: current holder during the season, final on the last-day publication.

Not here: expiry notices (05), but shape the function so 05 can add notices to its output.
