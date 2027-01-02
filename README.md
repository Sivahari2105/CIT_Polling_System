# PollFlow (CIT Polling System)

[![PollFlow CI](https://github.com/S-Sivahari/CIT_Polling_System/actions/workflows/ci.yml/badge.svg)](https://github.com/S-Sivahari/CIT_Polling_System/actions/workflows/ci.yml)

Polls and attendance for Chennai Institute of Technology. Staff send a poll to their class sections, students answer it, and staff see and export who did and did not respond.

## What each role can do

| Role | Access |
|---|---|
| Student | See and answer open polls for their own class, and change an answer until the poll closes |
| Faculty | Create polls for their own class, see its responses, export to Excel, fetch LeetCode stats |
| HOD | The same, for every section in the department. One poll can go to several sections |

Faculty also see polls the HOD sent to their class, but only the person who created a poll can edit or delete it.

## How polls work

- **Types:** LeetCode attendance, CodeChef attendance, problems solved, hackathon, G-Form and general.
- **Target:** all students, boys or girls.
- **Publish later:** students cannot see the poll until the chosen time.
- **Deadline:** the poll disappears for students. Staff can still see it.
- **Auto-delete:** 1 to 14 days after publishing, or permanent. The poll **and its responses** are deleted, so export first. Expired polls are hidden at once and removed by a database job that runs every 10 minutes.
- **Editing:** once someone has answered, existing options are locked. New ones can be added at the end.
- Dashboards refresh about every 15 seconds while the tab is open, and less often if the server is failing. A scheduled publication can wait for a five-second cache entry to expire before the next refresh.
- Staff see the newest 20 polls first and can load older ones.

## Local development with Docker

Use Node 24, npm and a running Docker engine (Linux containers). From the repo root run:

```sh
npm ci
npx supabase start -x studio,mailpit,imgproxy,storage-api,edge-runtime,logflare,vector,realtime,supavisor,postgres-meta
node tests/prepare.mjs
docker compose up --build -d --wait
node tests/docker.mjs smoke
```

The CLI runs its own PostgreSQL, PostgREST and gateway on ports 54322 and 54321. Use a trusted local machine. The first launch downloads images. The preparation script only accepts the local CLI and connects to a fixed loopback database. It applies setup.sql locally and inserts 15 DEMO sections, 1,000 students and 25 staff from sample.sql. Repeating it rotates test secrets, so recreate the app afterwards. Never use live credentials here. The Compose app listens on http://127.0.0.1:3200. The login page shows the real Google provider with placeholder credentials. The smoke test issues short-lived NextAuth sessions outside the app for invented accounts. No authentication bypass is compiled into the server.

Redis is optional. Set REDIS_URL to a dedicated redis:// or rediss:// endpoint for shared five-second class entries and per-account one-minute limits (30 answers, 10 creates, 6 LeetCode queue requests, 60 worker calls). A 429 includes Retry-After in seconds. Without Redis, requests go to the database and limits are skipped. The app logs connection failures and retries after five seconds.

Stop local services with `docker compose down` and `npx supabase stop`. Do not run seed or test scripts on a deployed server.

## Checks

Use the local setup above. The exact sequence is in [.github/workflows/ci.yml](.github/workflows/ci.yml). Run on an isolated, idle stack. Tests create and remove synthetic fixtures. Browser tests use Playwright Chromium.

```sh
npm run lint
npm run type-check
npm run build
npm audit --omit=dev
node tests/check-build.mjs
node tests/monitor.mjs
node tests/database.mjs race
node tests/constraints.mjs
node tests/usage.mjs
docker run -d --rm --name pollflow-test-redis -p 127.0.0.1:16379:6379 redis:7-alpine
node tests/redis.mjs
node tests/access.mjs
npx playwright install chromium --only-shell
node tests/browser.mjs
```

For local review screenshots, run `node tests/browser.mjs --review` against the synthetic stack. The images go to ignored `docs/review/`. For a direct replay of the original TypeScript with full Git history, `node tests/baseline.mjs` intentionally fails on the race.

Use `node tests/database.mjs legacy` only to reproduce the old race. It deliberately fails. It replays the two independent reads and writes from 69818c3 with both reads completed first. The race test uses two concurrent RPC calls instead. A saved answer must retain its exact label, or a writer must receive a conflict. The Redis test starts two local app processes on 3100/3101 and stops its own disposable container. The browser check issues encrypted fixture cookies outside the app and exercises the UI. It does not verify a real Google account.

## Local k6 measurements

Each run used one computer with an Intel Core i5-12450H, 12 logical processors, Windows build 26200, 16.83 GB host RAM and a Docker Desktop engine reporting 2.06 GB. The app, local Supabase stack, optional Redis and k6 2.4.0 shared the machine. The results measure local HTTP request duration. They exclude external Google sign-in and Internet latency.

| Scenario | Redis | Requests | Req/s | p50 ms | p95 ms | p99 ms | HTTP errors | Failed checks | Verified answers |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dashboard | off | 4000 | 66.65 | 39.56 | 287.53 | 377.64 | 0 | 0 | 0 |
| dashboard | on | 4000 | 66.66 | 29.58 | 76.33 | 163.45 | 0 | 0 | 0 |
| answers | off | 1000 | 18.19 | 23.19 | 44.29 | 69.33 | 0 | 0 | 1000 |
| answers | on | 1000 | 18.19 | 24.14 | 48.70 | 101.31 | 0 | 0 | 1000 |

The dashboard run used 1,000 virtual students, each doing four reads at 15-second intervals with staggered starts. The submission run spread 1,000 individual students over 55 seconds across 15 section rows of one logical poll. Each answer had to finish within one minute. PostgreSQL verified exactly 1,000 answers, 1,000 distinct students and 1,000 correct choices in each write run. Neither read run created an answer.

In this comparison Redis reduced dashboard p95 from 287.53 to 76.33 ms. Submission p95 was slightly higher with Redis (48.70 vs 44.29 ms). These are individual runs at an offered rate, not proof of maximum throughput, causality, production capacity or real adoption.

**Diagnostic run.** An earlier Redis dashboard trial had zero HTTP errors but 15 of 4,000 checks did not find the fixture. The smoke test had read a class before the fixture was inserted directly via SQL. Direct inserts bypass cache invalidation. The original results remain under `benchmarks/results/direct-insert/`. Publishing through the staff API passed all 4,000 checks in the repeated run shown above. The other three measurements used direct SQL fixture creation, outside the timed traffic. The runner now publishes through the staff API for every mode.

The recorded source revision in `machine.json` is the original local benchmark commit before the release history was consolidated. The Docker image digest and raw measurements have been preserved. The optional counters were disabled.

The [raw summaries and database counts](benchmarks/results/) include the exact machine and image details. Run `node benchmarks/report.mjs` to verify the saved results. To repeat, start the isolated setup above, then run `node benchmarks/run.mjs` from the repository root. This replaces local result files and recreates only the local app container per mode. The target is fixed to loopback inside that container's network namespace.

## Error monitoring

The server writes structured JSON to the hosting logs with only service, a fixed event category and time. Filter for service `pollflow` and group by event. Registration, auth, API, render, LeetCode and Redis failures are separated. No exception strings, account details or request bodies are sent by this reporter. The host may have independent access logs. Review redaction and retention before release. No third-party telemetry collector is required.

## Optional totals

See [usage.sql](supabase/usage.sql) and the [owner checklist](docs/RELEASE.md). The optional counter survives poll deletion. It was off during the benchmark. The local test rolls the migration back.

## Owner setup

See the [owner release checklist, rollback and usage count](docs/RELEASE.md) first. You need Node.js 24, a Supabase project and a Google OAuth client.

1. **Install:** `npm ci`
2. **Database:** new installations use `supabase/setup.sql`. For a compatible existing 69818c3 setup, the owner backs up and applies `supabase/atomic-polls.sql` before deploying. Never seed a live database.
3. **People:** fill `classes` first, then `staffs` and `students`, using the Supabase table editor or its CSV import.
   - Sign-in works only for emails in `staffs` or `students`.
   - `staffs.designation` is `HOD`, `CA` (class advisor) or `CDC`. Everyone except `HOD` gets the faculty dashboard.
   - A student belongs to the class with the same `department`, `section` and `year`.
   - Faculty need a `class_id`, or a `department` and `section` that match a class.
4. **Google:** in Google Cloud Console, add `http://localhost:3000/api/auth/callback/google` as an authorised redirect URI. Add your live address too when you deploy.
5. **Settings:** copy `.env.example` to `.env.local` and fill it in.
6. **Run:** `npm run dev`, then open http://localhost:3000

### Optional: fetch LeetCode data in the background

LeetCode profiles wait in a queue in the database. An open LeetCode window works through the queue, so nothing more is needed. To keep going after the window is closed, set `CRON_SECRET` to a long random text on your host, then run this in the Supabase SQL editor with your own address and secret:

```sql
create extension if not exists pg_net;

select cron.schedule('pollflow-leetcode', '* * * * *', $$
  select net.http_get(
    url := 'https://your-site.example/api/cron/leetcode',
    headers := '{"Authorization": "Bearer your-cron-secret"}'::jsonb,
    timeout_milliseconds := 55000
  )
  where exists (select 1 from public.leetcode_profiles where queued_at <= now())
$$);
```

Any other scheduler works too, if it can send that header.

Other commands: `npm run build`, `npm start`, `npm run lint`, `npm run type-check`.

## Security

The browser never talks to the database. Every request goes through `app/api`, which looks up the signed-in person and checks their role and class. `supabase/setup.sql` removes all table access from the public (anon) key.

`SUPABASE_SERVICE_ROLE_KEY` has full access to the database. Keep it in `.env.local` or your host's settings, and never in the code.

## Handling many users

- **Indexed sign-in lookup:** the database keeps emails in lowercase, so each request finds the person by index.
- **Shared cache:** Redis can reuse class poll rows for five seconds. Publishing, editing and deleting invalidate each affected class. Permissions, identities and answers are never cached.
- **Pages:** `staff_poll_page` in the database returns polls 20 at a time, using a cursor.
- **Spread-out refreshes:** browsers vary their refresh time and slow down after errors (`startPolling` in `lib/api.ts`).
- **LeetCode queue:** `leetcode_profiles` is both the queue and the saved results. One worker runs at a time, and results are reused for an hour.

## Project layout

```
app/                  Pages and API routes
components/staff/     Dashboard shared by faculty and HOD
components/student/   Student dashboard
lib/poll-rules.ts     Poll rules used by both browser and server
lib/server/           Database access, sign-in checks and poll operations
supabase/setup.sql    Database tables and permissions
types/                Shared types
tests/                Local checks for security, access, concurrency and UI
benchmarks/           k6 runner, reports and saved measurements
docs/                 Decisions and owner release checklist
```

Built with Next.js 16, React 19, TypeScript, Tailwind CSS, NextAuth, Supabase and optional Redis.

## Thank You

Thank you Ma'am and to all colleagues for the opportunity to work on this project. We appreciate your guidance, support, and the platform to build something meaningful for Chennai Institute of Technology.

## License
This project is proprietary and confidential.
