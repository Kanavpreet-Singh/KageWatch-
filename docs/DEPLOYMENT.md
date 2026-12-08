# Deployment

How the public instance at https://kage-watch-iota.vercel.app runs on free tiers. Free plans change, so check each provider's current terms.

| Part | Where | What to know |
| --- | --- | --- |
| Web | Vercel (Hobby), root `apps/web` | Function region is set in `apps/web/vercel.json` |
| PostgreSQL | Supabase (free), Tokyo | Pauses after a week without activity |
| Redis | Redis Cloud (free, 30 MB) | The eviction policy must be `noeviction` |
| Sentinel | Render (free web service, Docker), Singapore | Sleeps after 15 minutes without inbound requests |

Keep the web app and sentinel near the database. If you choose another database region, change `apps/web/vercel.json` and the sentinel's region to match.

## Secrets

Generate these once.

```bash
openssl rand -base64 32   # ENCRYPTION_KEY, the same for web and sentinel
openssl rand -hex 32      # BETTER_AUTH_SECRET, web only
```

## Database

Use Supabase's pooler addresses, because the direct one needs IPv6: the session pooler (port 5432) for migrations and the sentinel, the transaction pooler (port 6543) for Vercel. Append `?uselibpqcompat=true&sslmode=require` to both, and URL-encode special characters in the password.

Apply the schema from your machine with `DATABASE_URL=... pnpm db:migrate`.

**Then close Supabase's public API to these tables.** By default its public roles are granted access to every table in `public`, and the migrations do not enable row level security, so accounts and sessions would be readable with the project's publishable key. KageWatch never uses that API. Turn it off in the project settings, and revoke the grants as well:

```sql
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
```

## Web

Deploy with `DATABASE_URL`, `ENCRYPTION_KEY`, `BETTER_AUTH_SECRET`, `DEMO_PASSWORD` and `BETTER_AUTH_URL` (the public address, without a trailing slash).

Seed the demo from your machine with the same variables and `SCOUT_REGIONS`: `pnpm seed:demo`. The demo's monitors use exactly those regions.

## Sentinel

Build `apps/sentinel/Dockerfile` with the repository root as context. Set `DATABASE_URL`, `REDIS_URL`, `ENCRYPTION_KEY`, `APP_URL` and `SCOUT_REGIONS`, and the health check path `/health`.

Point a free external pinger at `/health` every few minutes so the service does not sleep. While it sleeps, nothing is checked.

Email alerts also need `SMTP_URL` and `MAIL_FROM`. Some free hosts block the usual SMTP ports, so you may need a provider that accepts port 2525.

Leave `PROBE_ALLOW_PRIVATE_HOSTS` unset. The sentinel refuses to start in production with it.

## Verify

```bash
node scripts/e2e.mjs https://your-app.example
```

It signs up a throwaway account and removes what it creates, apart from the account.

## More regions

The sentinel's own checks leave from wherever it is hosted. Naming several regions in `SCOUT_REGIONS` on one host gives several labels and one location, so name only the region you are in.

To check from somewhere else, deploy `apps/probe` as a separate project in that region with `PROBE_SHARED_SECRET` (32 characters or more), then give the sentinel the same secret and:

```
REMOTE_PROBE_URLS=fra=https://your-probe-fra.example/api/probe,iad=https://your-probe-iad.example/api/probe
```

Add those regions to `SCOUT_REGIONS` as well.
