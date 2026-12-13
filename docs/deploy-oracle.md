# Deploy: backend on Oracle Cloud

The backend runs with Docker Compose on the same VM as Project Hub, behind the shared Caddy proxy. Postgres stays on Supabase, the frontend stays on Vercel.

Host: `https://qore.88-96-34-23.sslip.io` (API under `/api`, Swagger at `/api-docs`).

## One-time VM setup

Docker, the `proxy` network and the Caddy proxy are already installed (see Project Hub's `docs/deploy-oracle.md`).

1. Create `/opt/qore`, `/opt/qore/env` and `/opt/qore/releases`, owned by the `deploy` user.
2. Copy `deploy/deploy.sh` to `/opt/qore/deploy.sh` and make it executable.
3. Create `/opt/qore/env/api.env`, readable only by `deploy`: the variables of the old Render service, one `KEY=value` per line **without quotes** (the file is read raw), plus `PROJECT_HUB_KEY`. `NODE_ENV` and `PORT` are set by Compose.
4. Copy `deploy/qore.caddy` to `/opt/proxy/caddy/sites/qore.caddy` and reload Caddy:
   `docker exec proxy-caddy-1 caddy reload --config /etc/caddy/Caddyfile`

## Deploy

From the repo, with a committed tree:

```bash
git archive --format=tar.gz HEAD | ssh -i ~/.ssh/project_hub_oracle ubuntu@88.96.34.23 'cd /opt/qore && sudo -u deploy -H /opt/qore/deploy.sh'
```

The script builds the image on the VM, waits until the new version is healthy and rolls back if it is not. It runs no migrations: the Supabase database is changed by hand.

## After the first deploy

- Vercel: set `NEXT_PUBLIC_API_URL` to `https://qore.88-96-34-23.sslip.io/api` and redeploy.
- Stripe: move the webhook endpoints to the new host.
- Vercel, for error tracking: `PROJECT_HUB_KEY` and `NEXT_PUBLIC_PROJECT_HUB_KEY`.
