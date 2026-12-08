---
status: accepted
---

# Wearables connect directly per provider, with one Marker Source per marker

We decided to pull WHOOP measurements through WHOOP's own Developer API and receive Apple Health measurements pushed from each friend's iPhone by the Health Auto Export app, rather than paying an aggregator. Synced measurements go through the same intake, review-by-exception and comparability rules as manual entry, and manual entry stays possible for every marker.

## Decisions

- **Provenance.** WHOOP measurements are `verified_import`, because the server fetches them from WHOOP. Apple measurements are `self_reported`, because the friend's own phone pushes them and they could be edited on the way. Provenance only drives the Verified badge, so this does not change scores.
- **Marker Source.** Each participant picks one Device Connection per marker. Synced measurements for that marker from any other connection are dropped. This stops a friend with both WHOOP and an iPhone from mixing devices and breaking comparability (SCR-13). By default WHOOP supplies resting heart rate and sleep, and Apple supplies VO₂ max, body fat and body weight. A participant can switch a marker's source at any time; they are warned that the marker's baseline restarts, and the new source's last 30 days are pulled in.
- **Device naming.** Apple measurements store the device as plain "Apple Watch" whatever the model, so upgrading the watch does not reset a baseline. The raw source name is kept in the stored payload.
- **Rescoring.** When a provider rescores a record we have already received, the sync writes a Correction of the latest measurement in that record's chain, instead of failing as an idempotency conflict.

## Considered options

- **Aggregator (Terra, Junction, ROOK, Spike).** Rejected: about $300–$450 a month to save a few days' work for a friends-only group.
- **Native iOS HealthKit app.** Rejected for now: it needs a Mac, a paid Apple Developer account, TestFlight and App Review.
- **Treat Apple data as verified.** Rejected: the data passes through a device the participant controls.
