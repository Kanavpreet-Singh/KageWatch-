# Deployment

This is the plan for running KageWatch on free tiers. **It has not been carried out or verified yet.** Free plans change, so check each provider's current terms.

| Part | Where | What to know |
| --- | --- | --- |
| Web | Vercel (Hobby) | Project root `apps/web` |
| PostgreSQL | Supabase (free) | Pauses after a week without activity |
| Redis | Redis Cloud (free, 30 MB) | The eviction policy must be `noeviction` |
| Sentinel | Render (free web service, Docker) | Sleeps after 15 minutes without inbound requests |

## Secrets

Generate these once and give the same values to the web app and the sentinel.

```bash
openssl rand -base64 32   # ENCRYPTION_KEY
openssl rand -hex 32      # BETTER_AUTH_SECRET (web only)
```

## Order

1. Create the database and Redis instance and note both connection strings.
2. Apply the schema from your machine: `DATABASE_URL=... pnpm db:migrate`.
3. Deploy the web app with `DATABASE_URL`, `ENCRYPTION_KEY`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (its public address) and `DEMO_PASSWORD`.
4. Seed the demo, with the same variables set locally: `pnpm seed:demo`.
5. Deploy the sentinel from `apps/sentinel/Dockerfile` (build context: repository root) with `DATABASE_URL`, `REDIS_URL`, `ENCRYPTION_KEY`, `APP_URL` and `SCOUT_REGIONS`. Set the health check path to `/health`. Email alerts also need `SMTP_URL` and `MAIL_FROM`.
6. Point a free external pinger at the sentinel's `/health` so it does not sleep.
7. Verify: `node scripts/e2e.mjs https://your-app.example`.

Leave `PROBE_ALLOW_PRIVATE_HOSTS` unset. The sentinel refuses to start in production with it.

## Regions

The sentinel's own checks leave from wherever it is hosted. Setting `SCOUT_REGIONS=iad,fra,sin` on one host gives three labels and one location, so set only the region you are actually in.

To check from somewhere else, deploy `apps/probe` as a separate project in that region with `PROBE_SHARED_SECRET` (32 characters or more), then give the sentinel the same secret and:

```
REMOTE_PROBE_URLS=fra=https://your-probe-fra.example/api/probe,sin=https://your-probe-sin.example/api/probe
```

Add those regions to `SCOUT_REGIONS` as well.
