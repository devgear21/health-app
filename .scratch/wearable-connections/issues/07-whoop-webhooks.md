# WHOOP webhooks

Status: needs-triage
Blocked by: 03

Spec: `../spec.md`: "WHOOP sync" (webhooks as an optimisation). Guide: `docs/wearable-integration-guide.md` §3.3.

Do:
- `src/app/api/integrations/whoop/webhook/route.ts`: verify `X-WHOOP-Signature` (base64 HMAC-SHA256 of timestamp + raw body with the client secret), reject old timestamps, then queue a fetch of the referenced record (recovery `id` is the sleep UUID). Handle `.deleted` events.
- The 6-hourly poll stays as the safety net.

## Comments
