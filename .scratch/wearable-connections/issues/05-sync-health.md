# Sync health on the Devices card and in the operations view

Status: ready-for-agent
Blocked by: 01

Spec: `../spec.md`: "Sync health". Requirement ADM-07.

Do:
- Record sync outcomes per connection (last success, last failure and reason, token expired/revoked).
- Devices card: status line and a Reconnect action for an expired or revoked WHOOP token; "No data for 3 days" notice.
- Admin operations view: entries for failed syncs, expired/revoked tokens and connections with no data for 3 days. No email.

## Comments
