# PollFlow release checklist for the owner

Use this checklist before merging or deploying PollFlow. A Git push can trigger a hosting integration. Confirm the target branch and pause automatic production deployment until the database migration is ready.

## Before deployment

- [ ] Review the diff from 69818c3, including the PostgreSQL grants and every function in [atomic-polls.sql](../supabase/atomic-polls.sql).
- [ ] Verify the GitHub Actions run for the exact revision being released. Check the local tests on an isolated stack first.
- [ ] Save a database backup, confirm that a restore is possible and record the currently deployed commit and settings in your private deployment system.
- [ ] Compare the live schema with the prior setup. Check for group_id, scheduled_at_time, deadline_at, auto_delete_at, text array options, the class and student columns, and the unique constraint on poll_id and student_reg_no. If they differ, reconcile them on a separate staging copy before proceeding. Do not blindly run the full setup on an existing database.
- [ ] Verify current credentials and allowed Google callback URLs. Use production-specific secrets. Never use local demo secrets, the synthetic sample script or the test issuer in production.
- [ ] Prepare Node 24, npm ci, npm run build, and the new revision. Configure NEXTAUTH_URL for the HTTPS origin, NEXTAUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and the existing CRON_SECRET if scheduled. SUPABASE_URL takes precedence. REDIS_URL is optional. Use a dedicated Redis database and encrypted transport when hosted.
- [ ] Announce a short write pause. Drain old workers and avoid mixed old/new writers. Export needed results before automatic expiry.

## Deploy and verify

1. Apply **supabase/atomic-polls.sql** to the backed-up compatible database as the owner. The two functions and service-only grants are installed together. Confirm the PostgREST schema cache sees both functions. If necessary, run `notify pgrst, 'reload schema';` after commit.
2. Deploy the approved app, keeping the previous build available. New installations may use setup.sql instead. Never load sample.sql on the live project.
3. Check HTTPS headers, login and role routing with authorized accounts. Use a designated test section. Have the owner create one test poll, submit and revise one response, inspect the result, export it and confirm the data. Check that a non-owner cannot change it. Have existing users refresh old open tabs.
4. Check error logs, scheduler health, Redis fallback and dashboard refresh. Resume normal traffic once verified. Record the deployment time and revision privately.

## Rollback

Pause writes again. Revert the web deployment and configuration to the recorded previous version, then confirm no new app process depends on these functions. The old race can recur on rollback. Keep writes paused if correctness cannot be assured. The new RPCs can safely remain unused, or remove **only** these additions if they did not exist before:

```sql
begin;
drop function if exists public.answer_poll(integer,text,integer,text,text);
drop function if exists public.edit_poll(integer,integer,jsonb);
commit;
notify pgrst, 'reload schema';
```

The atomic migration does not rewrite existing responses. Restore from the verified backup only if necessary, with a plan for any later writes. Do not delete the live schema or reset the project.

## Monitoring

Configure a host log view for JSON records with service `pollflow`. Review event frequency, especially `api`, `registration`, `render` and `redis`, before and after release. Configure alerts in the owner-controlled host if available. Verify raw access logs, Next.js platform logs and third-party services separately for data minimization. The in-app reporter cannot change the host's own logging policy.

## Optional usage totals

After approval, apply `supabase/usage.sql` separately to count activity from that point forward. Query `select polls, answers from public.pollflow_totals;` as owner. One multi-section insert counts once. Revisions update existing answers without counting again. Deleting records leaves totals intact. No identities are stored in this table. These are event totals, not unique people. The single counter row adds write contention. Disable the triggers using the commands at the end of the file if needed. Keep the totals table for continuity.

## Confirmed usage

Only the owner should run this read on the live database.

```sql
select count(distinct student_reg_no) from poll_responses;
```

Record the result and date in a private release record. It counts distinct respondents whose answers still exist. Automatic deletion and manual deletion can make the lifetime total higher. The k6 fixtures and any counter of answer rows cannot establish unique real users.

| Release evidence | Status |
| --- | --- |
| Approved revision / date | Pending owner |
| GitHub Actions URL | Pending owner |
| Live smoke test | Pending owner |
| Distinct retained respondents / date | Unconfirmed |
