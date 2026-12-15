# Deploying Dueless to one EC2 server

One server runs three containers: **Caddy** (HTTPS, ports 80/443), the **Django backend** and the
**Next.js frontend**. Caddy sends `/api/*` to Django and everything else to Next.js, so the site and
API share one domain (no CORS, cookies just work). The database stays on Supabase.
GitHub Actions builds the images, stores them in GitHub's registry (GHCR) and updates the server over SSH.

```
push to main → Backend tests → Deploy workflow → build 2 images → ssh → compose pull, migrate, up → health check
```

## One-time setup

### 1. The server
- AWS EC2, region **ap-south-1 (Mumbai)** to sit next to Supabase. Ubuntu 24.04, `t3.small` (2 GB) or bigger, 20 GB disk.
- Attach an **Elastic IP** so the address never changes.
- Security group: inbound **22**, **80** and **443**, all from anywhere. GitHub's build machines have changing addresses, so SSH cannot be limited to your IP. That is acceptable because the server accepts SSH keys only (Ubuntu's default); never enable password login.
- SSH in and install Docker:
  ```bash
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker ubuntu && newgrp docker
  sudo mkdir -p /opt/dueless && sudo chown ubuntu /opt/dueless
  ```

### 2. DNS
At the domain registrar add an **A record** for the domain (and `www`) pointing at the Elastic IP.
Wait until `nslookup <domain>` shows it; Caddy cannot get a certificate before that.

### 3. The server's `.env`
Copy `deploy/.env.example` to `/opt/dueless/.env` and fill every value. Generate the two keys with the
commands in the file. Use the Supabase **session pooler** URL. This file only ever lives on the server.

### 4. GitHub (repo → Settings → Secrets and variables → Actions)
| Kind | Name | Value |
|---|---|---|
| Variable | `DOMAIN` | the domain, e.g. `example.in` (no https) |
| Secret | `EC2_HOST` | the Elastic IP |
| Secret | `EC2_USER` | `ubuntu` |
| Secret | `EC2_SSH_KEY` | the **private** key whose public half is in the server's `~/.ssh/authorized_keys` (make a new pair just for deploys: `ssh-keygen -t ed25519 -f deploy_key`) |

Also: repo → Settings → Actions → General → Workflow permissions → **Read and write**.

### 5. First deploy
Actions tab → **Deploy** → Run workflow. Later, every push to `main` that passes *Backend tests* deploys itself.
The first run also applies database migrations.

## Day to day
- Logs: `cd /opt/dueless && docker compose logs -f backend`
- Roll back: set `IMAGE_TAG=<an older commit sha>` in `.env`, then `docker compose up -d`.
- Run a command: `docker compose exec backend python manage.py shell`

## Things to know
- **The database is shared.** `DATABASE_URL` points at the staging Supabase project, so staging and production
  see the same data and each deploy runs migrations against it. Split them before real users arrive.
- **Connection limit.** Supabase's session pooler allows 15 clients. Gunicorn uses 3 workers (3 connections), and
  every other client (your dev server, scripts) counts against the same 15.
- **Uploaded files** are in the Docker volume `dueless_files` on this server's disk until S3 is set up.
  Back that volume up; losing the server loses the files. Google Drive storage is unaffected.
- **HSTS** starts at one hour (`SECURE_HSTS_SECONDS=3600`). Raise it to a year once HTTPS is confirmed.
- **Google Drive:** add `https://<domain>/api/v1/storage/google/callback` as an authorised redirect URI and
  `https://<domain>` as a JavaScript origin in Google Cloud, then set the three `GOOGLE_OAUTH_*` values in `.env`.
