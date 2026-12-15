# Dueless backend

Django 5.2 (LTS) + Django REST Framework + PostgreSQL. A modular monolith: each app under `apps/` owns its models, `services.py` (the only place that changes data), `selectors.py` (reads) and `api/` (thin views).

Current state and roadmap: [`docs/HANDOFF.md`](../docs/HANDOFF.md).

## What exists

| App | Contents |
| --- | --- |
| `common` | Response envelope, error mapping, pagination, CSRF enforcement, health check, JSON 404/500 |
| `accounts` | `User` model, signup, login, logout, current user, failed-login lockout |
| `workspaces` | `Workspace` and `WorkspaceMember` models, the tenancy layer every business app inherits (see below), Personal workspace created at signup |
| `transactions` | Income and expenses: CRUD, server-side search/filter/sort/paging, period summary (totals, category split, trend) |
| `loans` | Loans tracked from the amounts the lender states (the server does no interest maths): loan number, service charge, total interest, EMI schedule (`LoanInstallment`), payments ledger (`LoanPayment`: EMI, part payment, full prepayment) |
| `subscriptions` | Recurring payments: CRUD, derived "Expiring soon", mark-as-paid (moves the renewal date), summary and upcoming renewals |
| `reminders` | Reminders with status derived from dates, completed or snoozed. Completing a repeating one creates its next occurrence |
| `analytics` | No tables. One report endpoint over transactions, loans, subscriptions and bills for a date range |
| `dashboard` | No tables. One overview endpoint for the home page, built from the other apps' selectors |
| `documents` | Document records + file storage behind one interface: local disk (dev), S3 (presigned links), or the workspace's own Google Drive (`drive.file` scope, token encrypted). Optional link to a loan |
| `insurance` | `InsurancePolicy` + `PremiumPayment`: CRUD, derived status (Active, Due soon, Overdue, Expiring soon, Expired, Matured), pay-premium (records a payment, moves to the next premium; renewing policies extend their cover), summary and upcoming premiums |
| `investments` | `Holding` + `InvestmentTransaction` ledger: CRUD, user-entered current value with an as-of date, totals and gain computed from the ledger, repeating instalments, summary with allocation, upcoming instalments |
| `bills` | Bills with `BillPayment` history: CRUD, derived status, mark-as-paid (records a payment, moves a repeating bill to its next due date), summary and upcoming payments |

Not built yet: Google login, email verification, password reset, OTP.

## Tenancy: how every business app stays isolated

Every business record belongs to a **workspace**, never directly to a user. A new app gets isolation by inheriting, not by remembering to filter:

1. The model subclasses `WorkspaceScopedModel` (`apps/workspaces/base.py`): adds `workspace`, `created_by`, timestamps and soft delete. Its default manager hides deleted rows.
2. The viewset subclasses `WorkspaceScopedViewSet` (`apps/workspaces/api/viewsets.py`): filters every query to the caller's workspace, sets `workspace` and `created_by` on create (a client cannot choose them), and soft-deletes.
3. The request picks a workspace with the `X-Workspace-Id` header, or defaults to the caller's Personal workspace. Membership is checked in the database; a workspace you don't belong to is a **404**, the same as one that doesn't exist.
4. Roles: `viewer` reads only, `member` changes their own records, `admin` and `owner` change anyone's.

Each feature's tests must include the isolation cases (see `apps/transactions/tests/`).

## Adding a feature (the pattern)

`models.py` (inherit `WorkspaceScopedModel`) -> migration -> `selectors.py` (read queries) / `services.py` (writes with rules) -> `api/serializers.py`, `api/filters.py`, `api/views.py` (inherit `WorkspaceScopedViewSet`), `api/urls.py` -> register in `INSTALLED_APPS` and `config/urls.py` -> tests (CRUD, validation, filters, isolation, roles, query counts).

## Run it locally

Requirements: Python 3.12, PostgreSQL 16.

```bash
cd backend
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements/dev.txt

cp .env.example .env        # then set DJANGO_SECRET_KEY (command is in the file)
createdb ...                # or create the role and database your DATABASE_URL points at

python manage.py migrate
python manage.py runserver  # http://localhost:8000/api/v1/health
```

| Command | What it does |
| --- | --- |
| `python -m pytest` | Run the tests: needs `TEST_DATABASE_URL` (a throwaway Postgres, never Supabase). GitHub Actions runs them on every push |
| `ruff check . && ruff format --check .` | Lint and format check |
| `python manage.py check --deploy` | Production security checklist (set `DJANGO_SETTINGS_MODULE=config.settings.prod` and the prod variables first) |

## API

Base path `/api/v1`. Every response is JSON in one of two shapes:

```json
{ "success": true,  "data": { }, "meta": null }
{ "success": false, "error": { "code": "validation_error", "message": "...", "details": { "email": ["..."] } } }
```

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `GET /health` | none | Liveness and database check (503 if the database is down) |
| `GET /auth/csrf` | none | Returns `{ csrf_token }` and sets the `csrftoken` cookie |
| `POST /auth/signup` | CSRF | `{ name, email, password }` creates the account, its Personal workspace, and signs in (201) |
| `POST /auth/login` | CSRF | `{ email, password }` signs in |
| `POST /auth/logout` | session + CSRF | Ends the session. Returns `data: null` with status 200 |
| `GET /auth/me` | session | The signed-in user, their start page (`landing_page`) and workspaces |
| `PATCH /profile` | session + CSRF | `{ name, email, phone? }`. Email and mobile number stay unique; `phone: ""` clears it |
| `POST /auth/password` | session + CSRF | `{ current_password, new_password }`. Signs out every other device; this one stays signed in |
| `GET /settings`, `PATCH /settings` | session (+ CSRF) | `{ preferences: { currency, date_format, landing_page }, notifications: { bills, emi, reminders, renewals, documents, email, push } }`. Created with defaults on first read |
| `GET /auth/sessions` | session | Devices signed in to the account: `id, device, ip_address, last_active, current` (newest activity first) |
| `DELETE /auth/sessions` | session + CSRF | Signs out every device except this one |
| `DELETE /account` | session + CSRF | Permanently deletes the account and all data in the workspaces it owns. 409 while it owns a workspace other people still use |
| `GET /transactions` | session | Paged list. Query: `search`, `type`, `category`, `payment_method`, `date_from`, `date_to`, `ordering` (`date`, `amount`, `created_at`, prefix `-` to reverse), `page`, `page_size` (max 100) |
| `POST /transactions` | session + CSRF | `{ type, amount, description, category, date, merchant?, payment_method?, notes? }` |
| `GET/PATCH/DELETE /transactions/{id}` | session (+ CSRF) | One transaction. Delete is a soft delete |
| `GET /transactions/summary` | session | `?date_from&date_to` (max one year): totals, previous-period totals, category split (top 6 + "Other"), trend per day (ranges up to 62 days) or per month |
| `GET /transactions/categories` | session | Distinct categories used in the workspace |

**Loans** (`/loans`): `GET/POST`, `GET/PATCH/DELETE /loans/{id}`, `GET /loans/{id}/schedule`, `GET /loans/summary`, `GET /loans/upcoming`, `GET/POST /loans/{id}/payments`.
The server does not calculate interest (the web form may suggest EMI, rate and total interest from each other; the API stores what it is sent). Create with `loan_amount, emi_amount, tenure_months, start_date, next_due_date` and optionally `loan_number` (unique per workspace), `service_charge`, `total_interest`, `interest_rate` (reference only), `outstanding_amount` (what is left today; defaults to the whole total), `installments_paid` (EMIs paid before adding it: stored as paid installments #1..N, monthly up to `next_due_date`; the latest takes any difference so the balance lands on `outstanding_amount`). Total payable = loan amount + service charge + total interest. The schedule is `outstanding_amount` divided into EMIs. The last one is what `tenure_months - 1` EMIs leave of the total, so it can be a little less or more than the EMI (lenders round the EMI); when that differs from the EMI by a whole EMI or more the figures disagree and the last one is simply the remainder; an EMI that would take over 40 years is a 400. PATCH accepts `loan_number, name, lender, type, interest_rate, notes` at any time; until the first payment is recorded (`terms_editable: true`) it also accepts the create terms (`outstanding_amount: null` = whole total) and rebuilds the schedule. After that the amounts are fixed (400) and change through payments.
`POST /loans/{id}/payments` takes `kind`: `EMI` (`installment_number`), `Part payment` (`amount`, `mode` = `reduce_tenure` | `reduce_emi`, `expected_outstanding`, optional `fee`) or `Full prepayment` (`expected_outstanding`, optional `fee`), plus `paid_on`, `payment_method`, `reference`, `notes`. A part payment rebuilds the unpaid installments; a full prepayment closes the loan and removes them. A `fee` is recorded but never lowers the balance. A stale `installment_number` / `expected_outstanding` is a `409`.

**Documents** (`/documents`): `GET` (filters `category`, `loan`, `search`, `ordering`; paged), `POST` (starts an upload: `category`, `filename`, `size_bytes`, optional `name`, `notes`, `expires_on`, `loan`; answers with the record and an `upload` instruction), `GET/PATCH/DELETE /documents/{id}`, `POST /documents/{id}/content` (multipart `file`, for storage that uploads through Dueless), `POST /documents/{id}/confirm`, `GET /documents/{id}/content[?disposition=inline]` (streams the file, or redirects to a presigned S3 link), `GET /documents/summary`, `GET /documents/expiring`. Accepted: pdf, png, jpg, webp, docx, xlsx, txt, csv, up to `DOCUMENT_MAX_BYTES` (15 MB). The server sets the content type from the extension and checks the real bytes. Status (`Valid | Expiring soon | Expired`) is derived from `expires_on`.
**Reminders** (`/reminders`): `GET/POST`, `GET/PATCH/DELETE /reminders/{id}`, `POST /reminders/{id}/complete` (`{due_date}`; a repeating reminder also creates its next occurrence, returned as `next`), `POST /reminders/{id}/snooze` (`{days}`, 1 to 30, default 1), `GET /reminders/summary`. Status (`Pending | Due today | Upcoming | Overdue | Completed | Snoozed`) is derived: completed beats snoozed, a snooze hides an overdue reminder until it runs out, upcoming means within 7 days. Repeat is `Does not repeat | Daily | Weekly | Monthly | Yearly`. The notification preference is stored but nothing is sent yet. If an overdue repeating reminder is completed, the occurrences missed in between are skipped.

**Analytics** (`GET /analytics?range=...`): `range` is `this_month | last_month | last_3_months | last_6_months | this_year | custom` (custom needs `date_from` and `date_to`, at most 366 days). Returns income, expenses and savings per month, category and income-source splits, a 12-month spending trend, loan/subscription/bill commitments, recent activity, and the change from the comparison period. Calendar ranges compare with the matching earlier calendar stretch (a month with the month before, a year with the previous year over the same dates); a custom range compares with the same length just before it. A change is `null` when the earlier period had nothing (a rise from zero is not a percentage). The savings-rate change is in percentage points. `savings_target` is `null` until Settings lets the user set one. `data` is `null` when nothing is recorded in the range.

**Dashboard** (`GET /dashboard?period=last_3_months|last_6_months|this_year`): monthly expenses compared with the same days of last month, upcoming payments over the next 30 days (loan EMIs, unpaid bills, subscription renewals, insurance premiums and investment instalments, soonest first; `count` and `total` cover all of them, `items` the first six), loans outstanding and paid this month, subscription cost, the spending series for the period, this month's categories, the five latest transactions and document alerts.

**Storage** (`/storage`): `GET`, `PATCH {provider: default|gdrive}`, `POST /storage/google/connect` (returns the Google consent address), `GET /storage/google/callback` (Google redirects the browser here; always ends in a redirect to the app), `POST /storage/google/disconnect`. Changing storage needs workspace owner or admin. A document keeps the provider it was stored with.

**Subscriptions** (`/subscriptions`): `GET/POST`, `GET/PATCH/PUT/DELETE /subscriptions/{id}`, `POST /subscriptions/{id}/mark-paid` (`{renewal_date, paid_on?}`), `GET /subscriptions/summary`, `GET /subscriptions/upcoming`. `status` is `Active | Trial | Paused | Cancelled`; `expiring_soon`, `renewal_in_days`, `cycle_label`, `payment_due` and `ended` are derived. `frequency` is `Weekly | Monthly | Quarterly | Yearly | Custom`; `Custom` needs `interval_count` (1-1095) and `interval_unit` (`Days | Weeks | Months`), and other frequencies clear both. Optional `account_number` (mobile, subscriber or consumer number), `for_whom` (free text) and `end_date`: once `renewal_date` is past `end_date` there is nothing to pay (`mark-paid` is refused and it leaves the estimates and upcoming list).

**Insurance** (`/insurance`): `GET/POST`, `GET/PATCH/DELETE /insurance/{id}`, `POST /insurance/{id}/pay-premium` (`{due_date, paid_on?, amount?, payment_method?}`; 409 if `due_date` is no longer current), `GET /insurance/summary`, `GET /insurance/upcoming`. A `Single` premium policy has no `next_premium_due`; a repeating one requires it. `premium_end_date` (last payable premium) clears `next_premium_due` once reached; life policies mature on `end_date`, other kinds renew (paying a premium that falls after `end_date` moves it to the day before the next due date).

**Investments** (`/investments`): `GET/POST`, `GET/PATCH/DELETE /investments/{id}`, `GET|POST /investments/{id}/transactions` (`{kind: Invest|SIP|Withdraw|Maturity|Income, amount, date, units?, note?}`; 409 on a closed holding), `POST /investments/{id}/contribute` (`{due_date, paid_on?, amount?}` records the repeating instalment and moves the date), `GET /investments/summary`, `GET /investments/upcoming`. `current_value` is entered by the user (setting it stamps `value_as_of`); there is no price feed. `invested`, `withdrawn`, `income`, `value`, `gain` and `gain_percent` are derived from the ledger. Gain is not annualised (no XIRR).

**Bills** (`/bills`): `GET/POST`, `GET/PATCH/PUT/DELETE /bills/{id}`, `POST /bills/{id}/mark-paid` (`{due_date, paid_on?, amount?, payment_method?}`), `GET /bills/summary?period=this_month|next_month`, `GET /bills/upcoming`. `status` (`Paid | Due soon | Upcoming | Overdue`) is derived; only a one-time bill is ever `Paid`.

The mark-paid and repay calls take the due date / installment the client believes is current. If it no longer is (double click, second tab) the answer is `409 conflict` and nothing changes. Payment dates up to one day ahead of the server's UTC date are accepted so users ahead of UTC are not refused their own "today".

Lists put the rows in `data` and the paging facts in `meta.pagination` (`page`, `page_size`, `total`, `total_pages`). Field names are `snake_case`; the frontend client converts to camelCase. Enum values are the labels the UI shows (`"Expense"`, `"Income"`). Deletes and logout return 200 with `data: null`, never an empty 204.

Error codes: `validation_error` (400), `invalid_request` (400), `not_authenticated` (401), `invalid_credentials` (401), `csrf_failed` (403), `permission_denied` (403), `not_found` (404), `conflict` (409), `drive_not_connected` (409), `drive_not_configured` (503), `storage_error` (502), `rate_limited` (429), `service_unavailable` (503), `server_error` (500).

### How a browser calls it

`frontend/src/shared/lib/api/client.ts` does all of this: it fetches the CSRF token on demand, sends `credentials: "include"` and `X-CSRFToken` on every unsafe request, drops the token after login, signup or logout (Django rotates it), retries once on `csrf_failed`, and converts snake_case to camelCase. Features never touch it.

## Security notes

- Passwords are hashed with Argon2id and validated server-side (length 8 to 128, a letter and a number, not common, not similar to name or email).
- Sessions are database-backed cookies: HttpOnly, SameSite=Lax, 14 days.
- CSRF is enforced on login and signup as well as authenticated requests, so a third-party site cannot sign a visitor in to someone else's account.
- Wrong password, unknown email and disabled account all return the same `invalid_credentials` response.
- Five failed logins per email **and** IP lock that pair out for 15 minutes. Keying on the pair means an attacker cannot lock the real owner out from another address. A per-IP throttle (30 login requests a minute, 20 signups an hour) covers guessing across many emails.
- Email is stored lowercase, enforced by a database constraint.
- **Signup reveals whether an email is registered** ("already exists"). The usual fix is email verification, which is not built yet.
- **Rate limits use the in-process cache**, which is per worker. Set `CACHE_URL` to Redis before running more than one worker or server.
- Behind a load balancer, set `TRUSTED_PROXY_COUNT` to the number of proxies, or every client appears to have the proxy's IP.
- Production settings (`config.settings.prod`) refuse to start without `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS`.

## Documents and file storage

| Setting | Meaning |
| --- | --- |
| `DOCUMENT_STORAGE` | `local` (default; files under `DOCUMENT_LOCAL_ROOT`, git-ignored) or `s3` |
| `AWS_STORAGE_BUCKET_NAME`, `AWS_S3_REGION_NAME` | S3 bucket (private, default encryption on). Credentials come from the usual AWS mechanisms (instance role in production) |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI` | Turn the Google Drive option on. Unset, the option reports "not set up" |
| `FRONTEND_URL` | Where the browser returns after the Google consent screen |
| `FIELD_ENCRYPTION_KEY` | Encrypts stored Google refresh tokens. Required in production; derived from the secret key in development. Changing it makes stored tokens unreadable, and those workspaces must reconnect |

**S3 needs once-only setup that Dueless cannot do for you:** a private bucket with default encryption and "block public access", and a CORS rule allowing `PUT` and `GET` from the app's origin (browsers upload straight to S3).

**Google Drive setup:** in Google Cloud, create a project, enable the Google Drive API, configure the OAuth consent screen (scopes `drive.file` and `email`) and publish it (in "Testing" mode refresh tokens expire after 7 days), create an OAuth client of type "Web application" with `GOOGLE_OAUTH_REDIRECT_URI` as an authorised redirect URI. Files pass through Dueless's server on their way to Drive; the benefit is that they live in the user's own Drive, not that Dueless cannot read them.

Not done yet: removing uploads that were started but never finished (a clean-up job), malware scanning, per-plan storage limits.
