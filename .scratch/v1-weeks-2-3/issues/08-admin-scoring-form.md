# Admin form for scoring settings

Status: done
Blocked by: 01

Spec: `../spec.md`, "Admin scoring form".

Today `src/app/admin/seasons/season-admin.tsx` has a raw "Rules JSON" textarea. The lifecycle is draft → approve (product_owner) → freeze (`src/server/services/season-lifecycle.ts`).

Do:
- Add form fields, pre-filled from the latest configuration:
  - marker weights (live total, must be 100%)
  - health/improvement split (must total 100%)
  - maintenance credit and progress settings
  - `minimumMarkers` and `requiredMarkers`
  - season baseline/endpoint dates
- Validate with the existing zod contract and save as a new draft configuration.
- Show "Approve & freeze" as one step for the product owner, running the existing two calls in sequence.
- Put raw JSON under an "Advanced" disclosure.
- A frozen configuration stays read-only. No mid-season edits.

## Comments

2026-11-15: Done, checked end to end in a browser against synthetic data (live check → save draft → Approve & freeze → frozen).
- `src/domain/policies/scoring-form.ts`: `formValuesFromRules()`, `checkScoringForm()` (plain-language problems: weights must total 100%, shares, maintenance credit, progress gap, markers needed ≤ active markers, required markers must have weight) and `rulesFromForm()`. A marker is active when its weight is above 0, and improvement share = 100 − health share.
- `scoring-config-form.tsx` replaces the raw JSON box. It is prefilled from the newest configuration that sets weights, laid over the defaults. Everything else is in "Advanced: other settings (JSON)" and gets merged on save. Save stays disabled while there are problems.
- The product owner gets one "Approve & freeze" button (approve, then freeze effective now). An admin who isn't the owner keeps "Freeze".
- Season dates already had a proper form ("New season"), so they're unchanged.
- Fixed the synthetic seed: it stored a partial `badgePolicy` that the server rejects, so configurations copied from it couldn't be saved.
