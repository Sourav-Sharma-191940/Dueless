# Dueless

Read `docs/HANDOFF.md` before planning or changing anything: it holds the current state, how to run the app, the conventions, the working agreements with the user and the backlog (section 10; next up is 10.11).

Short version of the rules that matter most:
- The only database is Supabase (local dev and staging). There is no local Postgres. Never write database passwords into the repo, docs or chat; they live only in `backend/.env` and `~/.pgpass`.
- Backend tests run on GitHub Actions on every push and never against Supabase. Locally run `ruff`, `tsc` and `eslint`; run fuller checks only when the user asks or the change is large.
- Don't commit or push without being asked. Never commit `backend/.env` or the `Design Personal Command Center (2) 2/` folder.
- Never kill processes you didn't start.
- The frontend uses a Next.js version newer than your training data: see `frontend/AGENTS.md`.
