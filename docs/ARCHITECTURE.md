# Architecture

KageWatch is a modular monolith with two deployables.

- **web** is a Next.js application. It serves the landing page, the dashboard and public status pages, and it is the only place users write configuration.
- **sentinel** is a long-running Node.js process that does the monitoring. It contains four roles (scheduler, scout, evaluator, notifier) which can run together in one process or be split and scaled separately with the `SENTINEL_ROLES` variable.

PostgreSQL is the source of truth. Redis carries jobs between roles through BullMQ and holds nothing that cannot be rebuilt from PostgreSQL.

```
 web ──────────────► PostgreSQL ◄──────── scheduler ── probe jobs ──► Redis
                         ▲                                              │
                         │                                              ▼
                     evaluator ◄──────── results ◄──── Redis ◄──── scouts (per region)
                         │
                         └── outbox ──► notifier ──► email / Slack / webhook
```

## A check, end to end

1. Every monitor stores `next_check_at`. A scheduler claims due monitors with `SELECT … FOR UPDATE SKIP LOCKED`, creates one **round** per monitor and advances `next_check_at`, all in one transaction. Any number of schedulers can run without leader election.
2. After the commit, one probe job per region is added to that region's queue. Job ids are derived from the round and region, so enqueueing twice is harmless.
3. A **scout** takes the job, performs the request and publishes the result. Scouts never connect to PostgreSQL, so one can run anywhere that can reach Redis.
4. The **evaluator** stores the result (unique per round and region). When every region has answered, or the round's deadline passes, it finalizes the round, updates the monitor's state and opens or resolves incidents in a single transaction.
5. State changes write rows to a notification **outbox** in that same transaction. The notifier delivers them with exponential backoff.

## Deciding that something is down

A single failed request proves very little. KageWatch separates three decisions.

- **Round verdict.** With two or more regions reporting, a majority (never fewer than two) must fail for the round to count as down. A minority of failures marks it degraded. If too few regions answer, the round is inconclusive and changes nothing, because that is a problem with KageWatch rather than the target.
- **Confirmation.** An incident opens only after `failureThreshold` consecutive down rounds. After the first one, the next round is brought forward so that confirmation takes seconds rather than a full interval.
- **Recovery.** An incident resolves only after `recoveryThreshold` consecutive up rounds.

The trade-off is detection latency: requiring agreement and repetition delays an alert by a few seconds in exchange for far fewer false alarms. Both thresholds are configurable per monitor.

Two things modify that flow. During a **maintenance window** a round is recorded and marked, but opens no incident and is left out of uptime; failure streaks restart, so a fault that outlives the window must be confirmed again. A round that saw a TLS **certificate** near expiry queues a warning, once per threshold, under the same row lock.

## Heartbeats

A heartbeat monitor reverses the direction: the job calls `/api/ping/<token>` and nothing is probed. The web app only records the time of the ping, at most once every five seconds. A scheduler loop opens an incident when the period plus grace has passed in silence, and resolves it when a later ping arrives, using the same row locks and notification outbox as every other incident. The token is looked up by hash, and an encrypted copy lets owners and editors see the address again.

## Failure of KageWatch itself

- **A scout dies mid-check.** Its BullMQ lock expires and the job returns to the queue for another scout in the region. If none exists, the round deadline passes and the round is finalized without that region.
- **A scheduler dies after committing but before enqueueing.** A sweep re-enqueues rounds that were never marked as dispatched.
- **Everything is down for an hour.** On restart each overdue monitor gets one check, not one per missed interval.
- **Scouts cannot keep up.** A monitor with a round still open is not scheduled again, so the backlog is bounded by the number of monitors.
- **A result arrives twice or late.** The unique constraint drops duplicates, and a finalized round cannot be finalized again. Rounds older than the last one applied to a monitor are recorded but do not change its state.

## Data

Raw results are kept for a short window and rolled up hourly per monitor and region, including a latency histogram for percentile estimates. Rollups are written inside the finalizing transaction, so they are counted exactly once. Dashboards over 7, 30 and 90 days read rollups only.

## Security

Monitor targets are attacker-controlled input. The probe resolves DNS itself, rejects any address that is not globally routable, and connects to the address it checked, which closes the DNS rebinding gap. Redirects are followed manually and re-validated at every hop. Dangerous request headers are refused, response bodies are capped, and stored headers and channel secrets are encrypted with AES-256-GCM.
