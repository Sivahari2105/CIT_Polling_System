# PollFlow decisions

## R1 · Concurrent writes
The old check and write could interleave. Each RPC now holds the same row lock through validation and write. Ordered group locks avoid opposite lock order. A label check also catches stale browser tabs, which locking alone cannot fix. Very popular polls serialize writers and may queue. The unique pair still permits changing an answer. Deploy the SQL before the server and drain old writers.

## R2 · Dependencies and browser policy
Followed the Next 15 and 16 upgrade guides for async params, ESLint and React. The browser ExcelJS bundle avoids Node storage adapters. npm's suggested downgrade was unsuitable, so pin patched unzipper and uuid versions and keep a workbook round-trip test. Review overrides when upgrading. Per-response nonces require dynamic pages. A static allowlist alone would block hydration. OAuth still depends on the owner's Google configuration.

## R3 · Shared state
Use node-redis over Redis or TLS. A class generation changes after each committed mutation so late cache fills cannot hide an edit. Five-second expiry bounds stale data after missed invalidation. No identity, authorization or student answers are cached. An atomic fixed window per hashed actor avoids shared-IP penalties. Bursts can straddle windows. Network failure bypasses both features and logs a generic warning. Database writes stay authoritative.

## R4 · Local isolation
Use the CLI stack for PostgREST and roles instead of emulating Supabase. A two-stage build copies only standalone output and static files to a non-root image. Local scripts issue short-lived cookies with a random local secret. There is no switch or login route to enable on production. Rotating the fixture file requires recreating Compose. Docker must reach the host gateway.

## R5 · Tests and CI
Exercise public HTTP handlers with fixture sessions and use a real browser and real local database instead of mocked permission functions. Direct database tests force races that the browser cannot reliably schedule. Browser sign-in does not cover Google's network or callback registration. CI needs Docker and public registry access. Check the GitHub run for the exact commit before release.

## R6 · Local benchmark
Use one synthetic session per virtual user, spaced starts and SQL postconditions in addition to HTTP metrics. A status-only check missed an out-of-band fixture insertion. Keep that trial and publish through the API in the runner. Sharing one machine limits extrapolation. The optional usage counter is not enabled for these measurements.

## R1 verification · Original source
The optional baseline harness loads the original TypeScript from Git and holds the first outgoing write until both checks finish. Against local PostgREST, all 100 forced overlaps produced a mismatch. The locked RPC test produced zero in 100. This is a deliberately scheduled interleaving and cannot estimate the frequency in production.

## R7 · Release boundary
Remove the unused standalone fetcher and obsolete lint configuration. Keep the integrated queue. Use a narrow owner-applied migration with an explicit rollback instead of resetting the database. An incompatible schema, old writers or an untested OAuth callback could break a rollout. The owner checks adoption because deleting polls also removes responses.

## R8 · Optional counts
After-insert transition tables count one logical group per insert and only new response rows. Updates and cascading deletes do not change totals. Storing identities would enable lifetime deduplication but conflict with data minimization. A singleton row can serialize writers, so this is an optional migration outside the benchmark and the local test rolls back.

## R9 · Operational errors
Emit allowlisted event categories and timestamps to host logs. Drop raw requests and exceptions rather than trying to redact arbitrary text after serialization. This loses stack-level detail, and separate hosting logs still require owner review. No external reporting account, new service or student identifier is needed.
