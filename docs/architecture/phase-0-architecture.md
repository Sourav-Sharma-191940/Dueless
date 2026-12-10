# Dueless backend: Phase 0 architecture

Status: **draft for review**. No backend code exists yet. Each phase is implemented only after the relevant section is approved.

Goal: design for millions of users, build infrastructure for the first few hundred, and make every later step a configuration change rather than a rewrite.

## 1. Decisions

| # | Decision | Choice | Why |
|---|----------|--------|-----|
| D1 | Primary database | PostgreSQL via Django ORM | Strongly related data (loans → installments, workspaces → members), transactions, constraints, aggregates for analytics. MongoDB is not used. |
| D2 | Architecture | Modular monolith (Django + DRF) | One deployable, clear module boundaries, extractable later. No microservices or Kubernetes. |
| D3 | Tenancy | Every business record belongs to a **workspace** | Enables family accounts and shared expenses without redesigning the data model. |
| D4 | Web auth | Django **session cookie** (httpOnly, SameSite=Lax) + CSRF | Simple revocation, and the Settings "Active sessions" screen already assumes it. Token auth (JWT) is added **only** when a mobile app needs it. |
| D5 | Google login | Frontend gets a Google **ID token**; backend verifies it and starts a session | No redirects or cross-site cookies. Replaces the redirect flow currently in `features/auth/api.ts`. |
| D6 | OTP | **Email OTP** first; mobile (SMS) OTP later behind the same interface | SMS in India needs DLT registration, which can wait. |
| D7 | IDs | UUID primary keys | No enumeration, safe to merge or shard later. Frontend ids change from `number` to `string`. |
| D8 | Money | `Decimal(14,2)` + 3-letter currency code | Exact arithmetic. Never floats. |
| D9 | Derived statuses | Bill/reminder/EMI statuses ("Overdue", "Due soon") are **computed at read time** from dates and payments | Stored statuses go stale. |
| D10 | Database hosting | **RDS PostgreSQL** (not Postgres in a container on the EC2 box) for staging and production | Managed backups and point-in-time recovery. Local development uses Docker. |
| D11 | API contract | Versioned `/api/v1`, OpenAPI via drf-spectacular, TypeScript types generated from it | Frontend and backend cannot drift. |
| D12 | Deferred (designed, not built) | Paid plans, usage limits, AI assistant, expense splits, settlements | Sections 9 and 10 define the hooks so they can be added without refactoring. |

Differences from the ChatGPT proposal: sessions rather than access+refresh JWTs for web (D4), RDS from the start (D10), derived statuses (D9), and deferring the billing/AI/split tables until their phases instead of creating them in the first migrations.

## 2. Stack

Next.js + TypeScript (existing) · Python 3.12 · Django 5 · DRF · PostgreSQL 16 · Redis · Celery (+ beat) · S3 · SES (email) · Docker · GitHub Actions · CloudWatch + Sentry · drf-spectacular · pytest-django · Argon2 password hashing.

## 3. Tenancy and permissions

```
User ──< WorkspaceMember >── Workspace ──< (all business data)
```

- Signup creates the user  and a **Personal** workspace (`kind=personal`, user is `owner`).
- Roles per membership: `owner`, `admin`, `member`, `viewer`.

| Action | owner | admin | member | viewer |
|---|---|---|---|---|
| Read workspace data | ✓ | ✓ | ✓ | ✓ |
| Create/edit own records | ✓ | ✓ | ✓ | |
| Edit/delete others' records | ✓ | ✓ | | |
| Invite/remove members | ✓ | ✓ | | |
| Delete workspace, transfer ownership | ✓ | | | |

- **Active workspace:** the `X-Workspace-Id` request header. If absent, the user's personal workspace is used, so the current frontend works unchanged.
- **Enforcement (never trust the frontend):**
  1. A `WorkspaceScopedViewSet` resolves the workspace and checks membership and role before any handler runs.
  2. Every business model uses a manager that filters by workspace; there is no unscoped `.objects.all()` in views.
  3. Cross-workspace access returns **404** (not 403) so existence isn't leaked.
  4. Mandatory tests: for every endpoint, user B cannot read or write user A's workspace.
- Personal workspaces cannot have members invited until the family phase; the schema supports it from day one.

## 4. Data model

MVP tables (Phases 2–8). Common columns on business tables: `id` (UUID), `workspace_id`, `created_by`, `created_at`, `updated_at`, and `deleted_at` (soft delete for financial records). Diagram: see the ER artifact (also below).

| Table | Key columns | Notes |
|---|---|---|
| `users` | email (unique, nullable), phone (unique, nullable), name, password, email_verified_at, last_login | At least one of email/phone required. |
| `social_accounts` | user_id, provider, provider_uid | Google. Unique (provider, provider_uid). |
| `user_sessions` | user_id, session_key, device, ip, location, last_active_at | Powers "Active sessions" and "Sign out other devices". |
| `otp_challenges` | user_id/target, purpose, code_hash, expires_at, attempts, consumed_at | Hashed, 10-min TTL, max 5 attempts, 60 s resend cooldown. |
| `user_settings` | user_id, currency, date_format, landing_page, notification flags | Matches the Settings screen. |
| `workspaces` | name, kind (personal/family), default_currency, owner_id | |
| `workspace_members` | workspace_id, user_id, role | Unique (workspace, user). |
| `workspace_invitations` | workspace_id, email, role, token_hash, expires_at, accepted_at | |
| `transactions` | type (expense/income), amount, currency, category, merchant, payment_method, date, notes | Frontend "Expenses". Index (workspace_id, date desc). |
| `loans` | name, lender, type, principal, outstanding, rate, emi, start/end dates, due day | |
| `loan_installments` | loan_id, number, due_date, principal, interest, total, balance, paid_on, paid_amount | Generated on loan creation; status derived. |
| `subscriptions` | name, plan, category, amount, frequency, next_renewal, status (active/paused/cancelled/trial), brand | |
| `bills` | name, payee, category, amount, due_date, frequency, payment_method, account, reminder, paid_on | Status derived; marking paid creates the next occurrence. |
| `reminders` | title, description, category, related, due_at, priority, repeat, notify_before, enabled, completed_at, snoozed_until | Status derived. |
| `documents` | name, category, type, s3_key, size, content_type, issued_on, expires_on, status | Metadata only; file lives in S3. |
| `notifications` | user_id, workspace_id, kind, title, body, read_at, source_type/id | Fed by reminders and bill/EMI/renewal jobs. |
| `audit_logs` | workspace_id, actor_id, action, target_type/id, ip, at | Auth events, deletes, role changes, exports. |

**Deferred tables** (created only in their phase): `expense_splits`, `expense_settlements`, `plans`, `user_subscriptions`, `feature_entitlements`, `usage_records`, and the AI tables.

Rules:
- Foreign keys use `PROTECT` for financial data; account deletion is an explicit service that anonymises or removes in order, not a cascade.
- Categories stay as validated strings in the MVP. A `categories` table is added when workspaces need custom ones.
- Recurring items (bills, subscriptions, reminders) advance by service code on "paid/renewed/completed", executed idempotently.

## 5. Authentication

Methods: email + password, Google, email OTP. Mobile OTP later.

**Email + password.** Signup → create user + personal workspace → send verification email (SES) → session cookie. Argon2 hashing, Django password validators, password reset by single-use expiring token, change-password revokes other sessions.

**Google.** Frontend obtains an ID token (Google Identity Services) → `POST /auth/google {id_token}` → backend verifies signature, audience, expiry and `email_verified` → finds or creates the user → session cookie. **Account linking:** link to an existing email account only if that account's email is verified; otherwise require the password first.

**Email OTP.** Used for email verification and optional passwordless sign-in. Stored hashed, 10-minute expiry, 5 attempts, 60 s resend cooldown, per-IP and per-target rate limits (Redis).

**Cookies and CSRF.** `app.<domain>` and `api.<domain>` share a registrable domain so cookies are first-party and `SameSite=Lax` works; local development proxies `/api` through Next.js rewrites. State-changing requests require the CSRF header.

**Session management.** `user_sessions` records device/IP; users can list and revoke sessions. Logout destroys the server session.

**Later (mobile app):** add token authentication as a second authenticator. No domain model change.

## 6. API conventions

- Base path `/api/v1`. Success: `{ "success": true, "data": …, "meta": … }`. Failure: `{ "success": false, "error": { "code", "message", "details": { field: [msgs] } } }`. This is the envelope already implemented in `frontend/src/shared/lib/api/types.ts`.
- Pagination: page number, with `meta.pagination { page, page_size, total, total_pages }` (matches the frontend type). Default 20, max 100. Cursor pagination can be added to very large tables later.
- Filtering/sorting via query params (`django-filter`), replacing the in-browser filtering the pages do today.
- Create endpoints accept an optional `Idempotency-Key`.
- Throttling on auth endpoints and expensive reports.

| Module | Endpoints (under `/api/v1`) |
|---|---|
| auth | `POST auth/signup, login, logout, google, forgot-password, reset-password, verify-email`; `POST auth/otp/request, verify`; `POST auth/password`; `GET/DELETE auth/sessions` |
| account | `GET/PATCH profile`, `GET/PATCH settings`, `DELETE account` |
| workspaces | `GET/POST workspaces`, members, invitations |
| transactions | CRUD `transactions`, `GET transactions/summary` |
| loans | CRUD `loans`, `GET loans/{id}/schedule`, `POST loans/{id}/repayments` |
| subscriptions | CRUD `subscriptions` |
| bills | CRUD `bills`, `POST bills/{id}/pay` |
| reminders | CRUD `reminders`, `POST reminders/{id}/complete`, `snooze` |
| documents | `POST documents/upload-url`, `POST documents` (confirm), CRUD, `GET documents/{id}/download-url` |
| dashboard / analytics | `GET dashboard`, `GET analytics?range=` |
| notifications | `GET notifications`, `POST notifications/{id}/read` |

## 7. Backend structure

```
backend/
  config/                 settings (base/dev/prod), urls, celery, asgi/wsgi
  apps/
    accounts/ workspaces/ documents/ transactions/ loans/ subscriptions/
    bills/ reminders/ notifications/ dashboard/ audit/ common/
      models.py
      services.py         business rules (the only place that mutates data)
      selectors.py        read queries
      api/                views.py, serializers.py, urls.py, filters.py
      tests/
  requirements/ (base, dev, prod)
  Dockerfile, docker-compose.yml, pyproject.toml
```

Rules (enforced in CI with `import-linter`, mirroring the frontend ESLint boundaries): views are thin and call services; apps talk to each other only through services; `common` depends on nothing.

## 8. AWS and deployment

| Stage | Setup |
|---|---|
| **Staging/MVP** (credits) | One EC2 (t4g.small) running Docker Compose: gunicorn/Django, Celery worker, Celery beat, Redis, Caddy/nginx for TLS. **RDS PostgreSQL** (db.t4g.micro, private subnet), private **S3** bucket, **SES**, CloudWatch logs, Secrets Manager/SSM for secrets. Region `ap-south-1`. No NAT gateway or load balancer yet. |
| **Growth** | ALB + Auto Scaling group of the same containers, ElastiCache Redis, RDS Multi-AZ, separate Celery worker group. |
| **Scale** | Read replicas, RDS Proxy/pgbouncer, partitioning of large tables, CloudFront, modules extracted only where load justifies it. |

- **CI/CD:** GitHub Actions: lint + tests + build image on PR; on merge push to ECR and deploy; migrations run as a release step; health-check and automatic rollback. AWS access through **OIDC and an IAM role**, no long-lived keys.
- **Environments:** `dev` (local Docker), `staging`, `prod`, each with its own database, bucket and secrets.
- **IaC:** Terraform for VPC, EC2, RDS, S3, IAM before production (Phase 10).
- **Frontend hosting is undecided** (see open questions).
- **Cost control:** billing alarm on day one. The AWS free plan ends after 6 months or when credits run out; do not rely on it for production.

## 9. Paid plans and entitlements (deferred, hook defined now)

When a feature has a limit (document count/storage, family members, exports), the code path calls one function, never inline `if user.is_premium`:

```python
entitlements.assert_can(workspace, "documents.upload", amount=file_size)
```

In the MVP this is a no-op for every plan. In Phase 9 it is backed by `plans`, `feature_entitlements`, `user_subscriptions`, `usage_records`, with Razorpay/Stripe webhooks. Only the call sites exist before then.

## 10. AI assistant (deferred)

Separate `ai` app. The model never gets database access; it can only call a fixed set of tools (`get_monthly_expenses`, `get_upcoming_bills`, `get_loan_summary`, `search_documents`, …) that go through the same services and workspace permission checks as the normal API. Sending financial data to an external model needs explicit user consent and a privacy-policy update.

## 11. Security and compliance

- Workspace isolation tests (section 3) gate every merge.
- S3: private buckets, SSE encryption, presigned URLs (5-minute TTL), size/type limits checked server-side (content sniffing, not just extension). Malware scanning (e.g. GuardDuty Malware Protection for S3) before files are downloadable.
- Don't store Aadhaar/PAN as data fields; documents are opaque files.
- **Optional Google Drive storage (added after this draft).** A workspace may keep new documents in its own Google Drive instead of S3: OAuth with the `drive.file` scope only (Dueless sees just the folders and files it creates), a "Dueless" folder with a subfolder per category and per loan, refresh token encrypted at rest, files relayed through the API. A document records which provider holds it, so both can be used side by side. Open question for the owner: Google's consent-screen verification and the 7-day refresh-token limit while the app is in "Testing" mode.
- Secrets only in Secrets Manager/SSM; never in code, images or logs. Logs exclude PII and tokens.
- Argon2, rate limiting, CSRF, secure/httpOnly cookies, HSTS, dependency scanning in CI.
- Backups: RDS automated backups with point-in-time recovery; test a restore before launch.
- India's DPDP Act: consent, access, correction and deletion requests need supported workflows (account deletion and data export are already in the product). Have this reviewed by someone qualified before launch.

## 12. Scaling checklist (design rules from the first commit)

Stateless app containers · no local file storage · config via environment · every list endpoint paginated · every query scoped by workspace and indexed accordingly · idempotent background tasks · no N+1 queries (tests assert query counts on list endpoints) · load-test before any large launch. Concurrency and request rates, not user count, decide when each stage in section 8 is needed.

## 13. Frontend changes needed when connecting

- IDs `number` → `string` (UUID) in every `data.ts`/`api.ts`.
- Remove fixture "today" constants and stored status fields; use server-derived statuses.
- Move search, filter, sort and pagination to query params (`django-filter`, `meta.pagination`).
- Replace the Google redirect flow with Google Identity Services + `POST auth/google`.
- Hide the mobile-OTP tab until SMS exists, or show it as "coming soon".
- Add a dashboard endpoint (the dashboard has no data layer today).
- Generate TypeScript types from the OpenAPI schema.
- Add a workspace switcher when family workspaces ship (header already supported).

## 14. Phases and acceptance

| Phase | Deliverable | Done when |
|---|---|---|
| 0 | This spec, ERD, API contract | Approved |
| 1 | Django project, Docker (Postgres, Redis, Celery), envelope, error handling, health, CI skeleton, OpenAPI | `docker compose up` works; health and tests green in CI |
| 2 | Accounts, Google, password, email OTP, sessions, settings | Frontend login/signup/settings work against the real API |
| 3 | Workspaces, membership, permissions | Isolation tests pass for every existing endpoint |
| 4 | Documents + S3 presigned upload | Upload/download/delete end to end |
| 5 | Transactions | Expenses page on real data |
| 6 | Loans + EMI schedules | Loans page on real data |
| 7 | Subscriptions, bills | Pages on real data |
| 8 | Reminders, notifications, dashboard, analytics | Remaining pages on real data |
| 9 | Plans and entitlements | Limits enforced through `entitlements.assert_can` |
| 10 | Security hardening, load tests, Terraform, production deploy | Restore drill and load test pass |
| 11–12 | AI assistant; family expense splits | Separate specs |

## 15. Open questions

1. **Frontend hosting:** Vercel/Amplify, or the same EC2? (Affects the cookie domain setup.)
2. **Domain name:** needed for HTTPS, cookies and SES sender verification.
3. **AWS account:** created before or after 15 July 2025, and is billing alerting set up?
4. **Email provider:** SES (cheapest, starts in sandbox) or something else?
5. **Mobile app:** planned? If yes, token auth moves earlier.
6. **Currencies:** INR only at launch, or multi-currency from the start?
