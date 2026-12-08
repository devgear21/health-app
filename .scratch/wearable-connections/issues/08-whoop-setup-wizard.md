# WHOOP developer app setup wizard

Status: done

Spec: `../spec.md`: "Hosting". Use the `wizard` skill.

Do:
- An interactive bash wizard that walks the owner through: creating the app at developer.whoop.com, setting the redirect URL (`https://<caddy-domain>/api/integrations/whoop/callback`, plus localhost for development), the v2 webhook URL, the scopes, generating `WEARABLE_TOKEN_KEY`, and putting `WHOOP_CLIENT_ID`, `WHOOP_CLIENT_SECRET`, `WHOOP_REDIRECT_URI`, `WEARABLE_TOKEN_KEY` and `WHOOP_ENABLED` into the Oracle VM's env.
- Ends with a connect test from the owner's own WHOOP account.

## Comments

**2026-12-08 (agent):** `scripts/setup-whoop.sh` written (linked from README). Six stages: VM/domain + SSH check; create app (both redirect URLs, the five scopes); v2 webhook URL; client ID/secret → local `.env.local` (localhost redirect, own local key); VM env upsert with backup, `WEARABLE_TOKEN_KEY` generated on the VM only if absent, `WHOOP_ENABLED` asked (default off until 03 ships and INT-09 passes), optional restart + `/api/health/ready` wait; connect test via a direct OAuth handshake with the owner's account (token exchange, profile read, refresh-token check, then revoke), plus an in-app connect when WHOOP is on. Not yet run by the owner. WHOOP Sandbox tier caps at 10 members.
