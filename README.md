# KageWatch

**Watch from every horizon. Verify every signal. Let no failure go unnoticed.**

[![CI](https://github.com/Kanavpreet-Singh/KageWatch-/actions/workflows/ci.yml/badge.svg)](https://github.com/Kanavpreet-Singh/KageWatch-/actions/workflows/ci.yml)

KageWatch watches websites and APIs from several scouts, and raises an incident only when they agree, more than once, that something is wrong. It is a distributed uptime monitor with a dashboard, an incident timeline, email, Slack and webhook alerts, and public status pages.

**Live:** [kage-watch-iota.vercel.app](https://kage-watch-iota.vercel.app), or go straight to the [read-only demo](https://kage-watch-iota.vercel.app/demo).

*Kage* means shadow: the sentinel that keeps watch while nobody is looking.

## What it does

- HTTP checks with a chosen method, headers and body, expected status codes, required response text, timeout and a "degraded when slower than" limit.
- Heartbeat monitors for cron jobs and workers: the job calls a secret URL, and silence past its grace period opens an incident.
- TLS certificate expiry warnings 14, 7 and 1 days ahead.
- Quorum across regions, confirmation before alerting, and confirmation again before resolving.
- Alerts by email, Slack or signed webhook, with per-channel preferences, retries with backoff and a visible delivery history.
- Uptime, response time and outage analytics over 1 hour to 90 days, per region.
- Uptime objectives with a 30-day error budget, and CSV export of hourly availability.
- Incident response: acknowledge to stop delayed alerts, add private notes, or publish updates to status pages.
- Maintenance windows: planned work is announced on status pages and raises no alerts or lost uptime.
- Public status pages that show names you choose and never the URLs behind them, with an embeddable status badge.
- An activity log of what people and API keys changed.
- A REST API with hashed, scoped, revocable and rate-limited keys.
- Team workspaces with owner, editor and viewer roles, single-use invitation links and a workspace switcher.
- A Ctrl+K palette to jump to any page or monitor.
- A read-only demo account.

## The demo

The demo workspace watches endpoints built into the app. Its "Payments API (drill)" monitor fails on purpose for five minutes of every half hour, so there is a real outage to look at, detected by the same code path as any other. Nothing in it is generated data.

## How it works

Two things are deployed: a Next.js web app, and a long-running **sentinel** that does the monitoring.

```
 web ──────────────► PostgreSQL ◄──────── scheduler ── probe jobs ──► Redis
                         ▲                                              │
                         │                                              ▼
                     evaluator ◄──────── results ◄──── Redis ◄──── scouts (per region)
                         │
                         └── outbox ──► notifier ──► email / Slack / webhook
```

The sentinel has four roles (scheduler, scout, evaluator, notifier) that run in one process or separately. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) follows a check through all of them.

Next.js 16, React 19, TypeScript, Tailwind CSS, Motion and Recharts on the front. PostgreSQL with Drizzle, Redis with BullMQ, Better Auth and Zod behind it.

## Engineering decisions

**One failed request is not an outage.** With several regions, a majority and never fewer than two must fail. Then it must happen again; the second check is pulled forward to ten seconds later instead of waiting a full interval. If too few regions answer, the round is *inconclusive* and changes nothing, because that is KageWatch's failure, not the target's. The cost is a few seconds of detection time in exchange for far fewer false alarms.

**PostgreSQL decides, Redis only carries.** Schedulers claim due monitors with `FOR UPDATE SKIP LOCKED`, so any number can run with no leader election. A partial unique index allows one open check round per monitor, and another one open incident. Duplicate jobs and late results hit those constraints and do nothing.

**Outages in KageWatch must not turn into a flood.** A monitor with a round still open is not scheduled again, so a slow or missing scout cannot build a backlog. After downtime each overdue monitor runs once, not once per missed interval.

**Scouts hold no database credentials.** They read jobs from Redis and write results back. A scout can run on untrusted or distant infrastructure and expose very little if compromised.

**Notifications use an outbox, not a queue.** The alert is written in the same transaction as the state change, so an incident cannot be committed without its notification or the reverse. Delivery is at least once.

**User-supplied URLs are treated as hostile.** The probe resolves DNS itself, refuses anything that is not a public address (loopback, private ranges, link-local and cloud metadata included), and connects to the address it checked, which closes the DNS rebinding gap. Redirects are followed by hand and re-validated at each hop, custom headers are dropped when a redirect leaves the origin, and response bodies are capped. Webhook and Slack deliveries go through the same guard. Stored headers and channel secrets are encrypted with AES-256-GCM and are never sent back to the browser.

**A modular monolith, on purpose.** The domain rules live in a package with no I/O, the web app and sentinel share one schema, and the roles can be split by setting an environment variable. Separate services would add deployments and network failures without solving a problem this project has.

## Running it locally

You need Node 22.12 or newer, pnpm 10 and Docker.

```bash
pnpm install
cp .env.example .env
```

Fill in `ENCRYPTION_KEY` (`openssl rand -base64 32`), `BETTER_AUTH_SECRET` (`openssl rand -hex 32`) and any `DEMO_PASSWORD`. Then:

```bash
pnpm infra:up      # PostgreSQL, Redis and a local mail catcher
pnpm db:migrate
pnpm seed:demo     # optional: the read-only demo workspace
pnpm dev           # web on :3000 and the sentinel
```

Open http://localhost:3000, or http://localhost:3000/demo to skip signing up. Alert emails land in Mailpit at http://localhost:8025.

Locally, all three regions run inside one process on your machine. The quorum logic is exercised for real, but the geography is not.

## Testing

```bash
pnpm test          # needs `pnpm infra:up`
pnpm typecheck
node scripts/e2e.mjs   # needs the app and sentinel running
```

The tests cover the verdict and incident rules, the SSRF guard, cross-workspace and viewer access, and the pipeline against real PostgreSQL and Redis. Two are worth reading:

- [lifecycle.test.ts](apps/sentinel/test/lifecycle.test.ts) takes a target down and brings it back, and follows the incident and its signed webhooks from start to finish.
- [crash-recovery.test.ts](apps/sentinel/test/crash-recovery.test.ts) kills a scout process in the middle of a check and waits for a second scout to finish it. On a development laptop that takes about six seconds.

[e2e.mjs](scripts/e2e.mjs) drives the browser through sign up, monitor management, a test notification and a published status page. CI runs all of the above.

## Deployment

KageWatch is live at https://kage-watch-iota.vercel.app, with a [read-only demo](https://kage-watch-iota.vercel.app/demo).

The public instance runs on free tiers: the web app on Vercel, PostgreSQL on Supabase, Redis on Redis Cloud and the sentinel on Render. It checks from one region, Singapore. The browser test suite has been run against it. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) describes the setup and its traps.

## Limitations

- Active checks are HTTP and HTTPS only. There are no TCP, DNS or ping monitors.
- Real multi-region monitoring needs scouts, or the small [probe function](apps/probe), hosted in those regions. The probe function has been exercised locally, not across continents.
- Accounts have no email verification or password reset. Invitations are links you send yourself.
- Percentiles beyond 24 hours are estimated from hourly latency histograms. Raw checks are kept for 7 days and rollups for 90.
- Nothing outside KageWatch watches KageWatch. If the sentinel or Redis stops, checks stop, and only the Scouts page shows it.
- There is no hosted error tracking. Services write structured logs.

## Screenshots

Taken from the live demo while the payments drill was failing.

### Landing page

![Landing page](docs/screenshots/landing.png)

### Overview during a drill outage

![Overview during a drill outage](docs/screenshots/dashboard.png)

### An incident, from first failed check to alert

![An incident, from first failed check to alert](docs/screenshots/incident-detail.png)

### A monitor

![A monitor](docs/screenshots/monitor-detail.png)

### Public status page

![Public status page](docs/screenshots/status-page.png)
