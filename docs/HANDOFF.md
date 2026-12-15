# Dueless: handoff for a new chat

> **Renamed from Zorvo to Dueless on 9 Dec 2026** (name and domain checks are in the chat that day). On 10 Dec 2026 the folder moved to `~/Documents/Dueless` (`backend/.venv` was rebuilt there). The GitHub repo was renamed to `Dueless` the same day. Domains to buy: `dueless.app`, `getdueless.com` (`dueless.com` is parked, possibly for sale; `dueless.in` unconfirmed). Indian trademark search (classes 9, 36, 42) still to do.

Paste this file (or point the assistant at it) at the start of a new session. It says what exists, how to run it, the conventions to follow, and exactly what to do next. Facts below were verified on 1 Dec 2026 unless marked otherwise. **Section 10 holds the backlog and research the user asked to be recorded for the next sessions; read it before planning.**

## 1. What Dueless is

A personal command center: expenses, loans/EMIs, subscriptions, bills, reminders, documents and analytics, with personal and (later) family accounts. Repo: `~/Documents/Dueless` (GitHub: `Sourav-Sharma-191940/Dueless`, branch `main`).

- `frontend/`: Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, TanStack Query, React Hook Form + Zod.
- `backend/`: Django 5.2 LTS, DRF, PostgreSQL 16, Argon2. Modular monolith, workspace-based multi-tenancy.

The user wants a production-grade app that can scale to millions of users, using free tiers for now (AWS credits, free services) and paid later. PostgreSQL was chosen over MongoDB (explained and accepted in the design doc).

## 2. Current status

| Area | State |
| --- | --- |
| Sign up, login, logout, current user | **Real** (backend + frontend, verified in a browser) |
| Expenses (transactions) | **Real** end to end |
| Loans (+ EMI schedule, repayments), Subscriptions, Bills (+ payments) | **Real** end to end (backend + frontend, verified in a browser 1 Dec 2026). Their `data.ts` fixtures are deleted |
| Documents (upload, download, categories, expiry, loan link, storage choice) | **Real** locally (file stored on disk, verified in a browser). **S3 and Google Drive code is written and tested against stubs/a fake only; never run against real AWS or Google** |
| Reminders (create, complete with next occurrence, snooze, calendar) | **Real** end to end. Notification preference is stored; **no alerts are sent yet** |
| Dashboard, Analytics | **Real** end to end, computed on the server from the real records. Analytics' savings goal is still empty (Settings has no field for it yet) |
| Settings (profile, preferences, notification flags, change password, active sessions, delete account) | **Real** end to end (13 Dec 2026, uncommitted; browser-checked). Preferences are stored, but **currency and date format are not applied across the app yet** (amounts stay ₹, dates stay DD MMM YYYY). The start page is applied after sign-in. Notification flags are stored; **no alerts are sent yet** |
| Google sign-in, mobile OTP, forgot/reset password | **Removed** (they were demo-only). To be rebuilt on the real backend |
| Email verification | Not built. `User.email_verified_at` exists but is never set |
| Docker, Celery, Redis, CI, AWS, Terraform | Not started (Docker is not installed on this Mac) |

Verification at the last checkpoint: backend 531 tests pass (loans 93, documents 99, reminders 54, analytics 57, dashboard 21); `ruff`, `tsc`, `eslint` and `next build` clean; Playwright runs for Loans, Subscriptions + Bills, Loans + Documents, and Dashboard + Reminders + Analytics passed against the real servers (the scripts live in `/tmp/pw`, **outside the repo**, so a reboot can delete them: copy them into the repo before relying on them).

**Committed and pushed (checked 6 Dec 2026):** `fad4fec` (backend) and `33b38ca` (frontend connected to the backend) are on `origin/main`. Not yet committed: `docs/` and the root `README.md` changes, and everything since 6 Dec (Postgres lock-down notes, the Dueless rename). The Playwright scripts that lived in `/tmp/pw` are **gone** (only `node_modules` was left): browser checks must be rewritten, this time inside the repo. The folder `Design Personal Command Center (2) 2/` (Figma export) is untracked on purpose; the user said to leave it.

## 3. Run it locally

**There is no local Postgres (removed 10 Dec 2026, along with pgAdmin).** The app, run on the laptop, uses the Supabase staging database through `DATABASE_URL` in `backend/.env` (see 10.5). Production is undecided.

**Tests run on GitHub Actions** (`.github/workflows/backend-tests.yml`) on every push to `main` and every pull request, against a throwaway Postgres that lives only for that run. `config/settings/test.py` refuses to start without `TEST_DATABASE_URL` and refuses any Supabase address, so tests can never touch real data. Locally, only `ruff`, `tsc` and `eslint` run.

**Port 3000 is taken by another project** ("Shubh Hyundai Dashboard", a different Next app talking to a backend on 5050). Never kill it. Dueless runs on **3100**:

```bash
# backend (terminal 1). After pulling new code run: pip install -r requirements/dev.txt && python manage.py migrate
cd backend && source .venv/bin/activate
CORS_ALLOWED_ORIGINS=http://localhost:3100 CSRF_TRUSTED_ORIGINS=http://localhost:3100 FRONTEND_URL=http://localhost:3100 python manage.py runserver 8000

# frontend (terminal 2)
cd frontend && npm run dev -- -p 3100        # http://localhost:3100
```

The backend's dev default only allows origin `http://localhost:3000`, hence the env vars (`FRONTEND_URL` is where the browser returns after the Google Drive consent screen). Uploaded files in development are written to `backend/private_files/` (git-ignored). Optional env vars for documents are listed in `backend/.env.example` and `backend/README.md`; without Google credentials the Drive option reports "not set up". Dependencies added since the first handoff: `boto3`, `requests`, `cryptography` (all in `requirements/base.txt`). `frontend/.env.local` (git-ignored) holds `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1`. `backend/.env` (git-ignored) holds `DJANGO_SECRET_KEY` and `DATABASE_URL`.

Checks:

```bash
cd backend && source .venv/bin/activate && ruff check . && ruff format --check .   # pytest runs on GitHub Actions
cd frontend && npx tsc --noEmit && npx eslint
```

Test accounts created during checks were deleted. Staging currently holds only the user's own account. **Database credentials and how to look inside the database are in section 10.5.**

## 4. Backend structure

```
backend/
  config/settings/       base, dev, test, prod (prod refuses to start without ALLOWED_HOSTS / CORS / CSRF origins)
  config/urls.py         mounts each app's API under /api/v1
  apps/
    common/              envelope renderer, error handler, pagination, CSRF, health, JSON 404/500
    accounts/            User (UUID, email unique+lowercase by DB constraint), signup/login/logout/me, lockout
    workspaces/          Workspace, WorkspaceMember; shared tenancy layer:
      base.py              WorkspaceScopedModel (workspace, created_by, timestamps, soft delete)
      context.py           workspace from X-Workspace-Id header (default: Personal), membership check
      api/viewsets.py      WorkspaceScopedViewSet + WorkspaceAccess role rules
    transactions/        Expenses API (model, selectors, api/{views,serializers,filters,urls}, tests)
    loans/               Loan + LoanInstallment + LoanPayment, rules.py (schedule split, no interest maths), services.py (create, EMI, part payment, full prepayment)
    reminders/           Reminder, rules.py (derived status), services.py (complete, snooze)
    analytics/           ranges.py (date ranges and comparison periods), selectors.py (the report)
    dashboard/           selectors.py (the overview, built from other apps' selectors)
    documents/           Document + WorkspaceStorage, files.py (accepted types, byte checks), storage/ (local, s3, google_drive), services.py
    subscriptions/       Subscription, rules.py (derived values), services.py (mark paid)
    bills/               Bill + BillPayment, rules.py (status), services.py (mark paid)
  conftest.py            shared fixtures (user, other_user, workspace, family, make_member, auth_client, csrf_client)
```

Per-app layout: `models.py`, `selectors.py` (reads), `services.py` (writes with rules), `api/` (thin views), `tests/`.

### Endpoints (all under `/api/v1`)

`GET health`, `GET auth/csrf`, `POST auth/signup`, `POST auth/login`, `POST auth/logout`, `GET auth/me`, and for transactions: `GET/POST transactions`, `GET/PATCH/DELETE transactions/{id}`, `GET transactions/summary?date_from&date_to`, `GET transactions/categories`. Full details are in `backend/README.md`.

## 5. Conventions (follow these)

**API**
- Envelope: `{success:true,data,meta}` / `{success:false,error:{code,message,details?}}`. Lists put paging in `meta.pagination` (`page,page_size,total,total_pages`).
- Never return an empty 204: the frontend parses JSON from every reply. Deletes and logout return 200 with `data: null`.
- Fields are `snake_case`; the frontend client converts to camelCase both ways.
- Enum values are the labels the UI shows (`"Expense"`, `"Income"`, `"Due soon"`, ...). One vocabulary end to end.
- Money: `Decimal(14,2)`, sent as JSON numbers. Dates are ISO strings; the frontend formats them.
- Derived values (statuses like Overdue/Due soon, loan progress) are **computed on read**, never stored.
- Auth: Django session cookie (httpOnly, SameSite=Lax) + CSRF on every unsafe request, including login and signup. Same error for wrong password / unknown email / disabled account. 5 failed logins per (email, IP) lock that pair for 15 min.

**Tenancy (the most important rule)**
- Every business record inherits `WorkspaceScopedModel`; every viewset inherits `WorkspaceScopedViewSet`. A record in another workspace is a **404**, never 403.
- A client can never set `workspace` or `created_by` (the viewset does).
- Roles: viewer = read only; member = change own records; admin/owner = change anyone's.
- **Every new feature must ship tests for:** CRUD, validation, filters, **isolation** (other user's data invisible), roles in a shared workspace, query counts, and the 404 body shape. Copy `apps/transactions/tests/`.
- Watch for IDOR through foreign keys: any serializer field that references another record must validate that it belongs to the same workspace.

**Frontend**
- A connected feature has `types.ts`, `constants.ts`, `api.ts`, `hooks.ts`, components. **No fixtures.** It is "done" when its `data.ts` is deleted.
- All HTTP goes through `shared/lib/api/client.ts` (cookies, CSRF + one retry, `X-Workspace-Id`, case conversion, 401 -> session cleared). Use `requestWithMeta` for paged lists, `requestAll` for small collections, `applyApiError` to map server field errors onto forms.
- Large collections are filtered, sorted and paged on the server (see `features/expenses`); filter changes reset to page 1; search is debounced.
- Mutations invalidate their query keys rather than patching the cache by hand.
- Statuses are server-derived: remove frontend date math and stored status fields when connecting a feature.
- Module boundaries (ESLint-enforced): features never import other features; `shared/` never imports features; `app/` imports a feature only through its `index.ts`.
- `frontend/AGENTS.md` says this Next.js version differs from training data: read `node_modules/next/dist/docs/` before writing Next-specific code. `NEXT_PUBLIC_*` values are inlined at build time.
- Styling: no literal colours; use theme tokens (`src/styles/theme.css`) and shared components. Inline `style` only for data-computed values.
- `shared/lib/api/client.ts` still exports `isBackendConfigured = false`. Features not yet connected use it to keep returning fixtures. **Delete the flag and the fallbacks when the last feature is connected.**

## 6. Next steps (in order)

Connect one feature at a time: backend app + tests, then frontend `api.ts`/hooks/page, delete its fixtures, then a browser check. Use `apps/transactions` and `frontend/src/features/expenses` as the template.

1. ~~Loans~~, 2. ~~Subscriptions~~, 3. ~~Bills~~: done. See `backend/README.md` for their endpoints. Choices worth knowing: loan terms are locked once a payment is recorded (they generate the schedule; before that they can be corrected); installments are numbered from 1 over the whole loan: EMIs paid before it was added (`installments_paid`) are stored as paid installments with no payment rows; small collections load whole and filter in the browser (no server list filters); `payment_account` is free text (there is no accounts table); the server computes statuses in UTC. **The server does not calculate interest**: it stores loan amount, service charge, total interest, EMI and tenure as submitted; the schedule only divides what is owed into EMIs, and part/full prepayments rebuild it. Since 10 Dec the add form suggests EMI / rate / total interest from each other (see 10.2).
4. ~~Reminders~~: done.
5. ~~Documents~~: done for local storage. **Still to do for S3/Drive:** create the bucket (private, encrypted, CORS for the app origin) and the Google OAuth client (see `backend/README.md`), set the env vars, and run one real upload/download against each. Until then they are untested against the real services.
6. ~~Dashboard and Analytics~~: done.
7. ~~Settings~~: done (13 Dec 2026). `UserSettings` and `UserSession` tables (migration `accounts.0002`, applied to staging); endpoints `GET/PATCH /settings`, `PATCH /profile`, `POST /auth/password` (signs out other devices), `GET/DELETE /auth/sessions`, `DELETE /account`. Sessions are recorded at sign-in (device from the User-Agent, IP from `REMOTE_ADDR`, no location) and kept fresh by `DeviceActivityMiddleware`. Account deletion wipes every record in the user's workspaces (found through the workspace FKs, retried until PROTECT order works out), deletes stored files, then the user; it refuses with 409 while the user owns a workspace other people still belong to. **Still open:** apply currency/date format app-wide; savings goal for Analytics; deletion asks for no password.
8. The user's backlog and research items (insurance, loan changes, budgets/accounts, investments, environments, Drive/S3 setup, server-driven UI) are in **section 10**, with a suggested order in 10.9. After those: Google sign-in (frontend sends a Google ID token, backend verifies it; link to an existing account only if its email is verified), email verification and password reset (console email backend in dev, SES later), mobile OTP behind a swappable SMS interface, family workspaces + invitations, Dockerfile/compose, GitHub Actions CI, AWS deployment.

## 7. Decisions pending from the user

From the design doc's open questions: frontend hosting (Vercel/Amplify vs EC2), domain name, whether the AWS account is older or newer than 15 July 2025 and whether billing alerts are set, whether a mobile app is planned (would bring token auth forward), and INR-only vs multi-currency at launch. None blocks local development.

The user has not yet said whether to commit. Ask whether they want a branch or `main`.

Added by the user's backlog (details in section 10): mobile app technology and timing; whether a separate staging environment and AWS account are wanted now; whether investments returns (XIRR) may be calculated (loans deliberately do not calculate interest); how much of the UI should be server-driven (10.8); whether to track family members as people who do not have app accounts (needed for insurance).

## 8. Known gaps and risks

- Reminders: nothing is delivered. The notification preference and `enabled` flag are stored for when email/push exist. Reminders are not linked to bills, loans or documents (the "related item" is free text).
- Analytics/Dashboard: all dates and "this month" follow the server's UTC clock, so for a few hours each night in India the page can be a day behind the user's calendar. The savings goal is empty: Settings has no field for it yet.

- Documents: an upload that is started but never finished leaves a `pending` record (hidden from lists) and, for S3, possibly a stray object. A clean-up job is not written. No malware scan. A document download link opened in a new tab cannot carry `X-Workspace-Id`, so it only works for the Personal workspace until workspace switching is built.
- Google Drive: refresh tokens are encrypted with `FIELD_ENCRYPTION_KEY`; rotating the key needs a re-encryption step that does not exist. If a user removes Dueless's access in their Google account, the connection is cleared the next time it is used and they must reconnect.

- Rate limits and lockout use the in-process cache: per worker only. Set `CACHE_URL` to Redis before running more than one worker.
- Behind a load balancer set `TRUSTED_PROXY_COUNT` or every client looks like the proxy.
- Signup reveals whether an email is registered ("already exists"). Email verification is the usual fix.
- Production HSTS is a short 1 hour on purpose; raise it only once HTTPS on the final domain is confirmed.
- No OpenAPI schema yet (planned: drf-spectacular + generated TS types).
- Transaction category is a free string (no categories table yet). Account deletion is not implemented.
- The Expenses add form's account field was removed (it saved nothing). Workspace switching has header support in the API and client (`setActiveWorkspace`) but no UI, and only Personal workspaces exist in practice.
- Two toasts can stack briefly after a save (Sonner keeps the previous one). Cosmetic.
- Python tests expect `backend/.env` (or env vars) to provide `DATABASE_URL`; `DJANGO_SECRET_KEY` is set by the test settings.

## 9. Working agreements with the user

- Build **one feature at a time**, verify each (tests + a real browser run), then move on. Say plainly what is not done.
- Don't commit, push or delete outside the requested scope without being asked. Never kill processes you didn't start (port 3000 belongs to another project).
- The user prefers plain, short explanations and wants honest status, including what is still fake.
- Keep a running list of verification evidence in the reply (tests run, browser checks), not just "done".
- **Save tokens (10 Dec 2026):** don't run tests or browser checks after minor changes; run `ruff`, `tsc` and `eslint`, and run the full checks only when the user asks or the change is large. The backend tests run on GitHub Actions on every push.
- **When the user says delete, delete:** an explicit delete instruction is the confirmation; don't ask again.
- Think like a user filling the form: fewest fields, progressive disclosure, Indian household cases first.

## 10. Backlog and research (recorded from the user's questions, 1 Dec 2026)

Everything here is a **proposal, not a decision**. Each item says what exists today, what is missing, and what to ask the user before building. Build one at a time, with tests and a browser run, as in section 9.

### 10.1 Insurance (health, life, term, vehicle) for the user and family, with premiums

- **Today:** there is no insurance feature. The closest pieces: Documents (category "Insurance", with an expiry date) for the policy file, a Bill with frequency "Yearly" for the premium, and a Reminder. None of them knows the insurer, policy number, sum assured, or who is insured. There is also no concept of a **family member who has no app account** (workspace members are people with logins).
- **Interim advice for the user:** upload the policy under Documents > Insurance with its renewal date, and add the premium as a Bill.
- **Proposal:** a new `insurance` app (tenancy rules as usual).
  - `InsurancePolicy`: type (Health, Term life, Life/endowment, Vehicle, Home, Travel, Other), insurer, policy number, plan name, insured people, policyholder, sum assured, premium amount, premium frequency (monthly, quarterly, half-yearly, yearly, single), next premium due, start date, renewal or maturity date, nominee, notes. Status derived on read (Active, Premium due, Expiring, Lapsed risk, Matured).
  - A premium-payments ledger like `BillPayment`; documents linked like loan documents (nullable FK, validated to the same workspace).
  - Feed premiums into the Dashboard "Upcoming payments" and the Analytics commitments directly from the policy, so the user never has to enter a premium twice as a Bill.
  - A `Person` model (name, relation, date of birth) for family members without accounts. Insurance needs it first; Documents and medical records can use it later.
- **India specifics to research:** health floater vs individual and sum insured, waiting periods and no-claim bonus; term policy where premium-paying term differs from policy term; vehicle insurance (legally required, IDV, NCB); endowment/ULIP policies that overlap with investments (10.4); 80C/80D tax tagging; claim tracking (claim number, status, amount) as a later step.
- **Ask the user:** do they want family members as `Person` records now? Which policy types first? Should claims be tracked?
- Never store Aadhaar/PAN or card numbers as fields (design doc, section on security).

### 10.2 Loans: closing, part payment, and changing the EMI

- **Built and verified (1 Dec):** EMI payment, **part payment** with either "Finish sooner" (same EMI, shorter tenure) or "Pay less each month" (same end date, lower EMI), **full prepayment** ("Close loan", pays the whole remaining balance), an optional lender fee on part payments and closings, payment history. The balance guard (`expected_outstanding`) refuses a stale second click with 409.
- **Missing, in order of value:**
  1. **Change EMI** without a lump sum (raise the EMI to shorten the tenure, or lower it): `POST /loans/{id}/change-emi`, rebuild the unpaid installments with `rules.build_schedule`, record it in the ledger. This is the "increase the EMI to decrease the tenure" case.
  2. **Close with a different settlement amount.** Today "Close loan" pays exactly what Dueless thinks is owed. The lender's foreclosure figure usually differs. Let the user enter the amount actually paid; record the difference.
  3. **Balance adjustment** (reconcile with the lender's statement when rate resets or charges changed the balance): a ledger entry of kind "Adjustment" with a note.
  4. Later: EMI holiday or moratorium, late-payment charge on a missed EMI, top-up loan, balance transfer, correcting a mistake in the original terms (today: delete and re-add).
- **Rule (changed by the user on 10 Dec 2026):** the **server** still does no interest maths: it stores what is submitted and the schedule is simple division. The **Add loan form** now links EMI, interest rate and total interest with the reducing-balance EMI formula (`frontend/src/features/loans/loanMath.ts`; amount borrowed = loan amount + service charge): typing one fills in the other two, all stay editable. Tenure (months) is required on create. **Terms (amounts, tenure, dates) are editable until the first payment is recorded** (changed by the user on 10 Dec): Edit then opens the full add form (`AddLoanModal` with `loan`), PATCH accepts them and `services.update_loan_terms` rebuilds the schedule; the API exposes `terms_editable`. After a payment they are locked and Edit shows the short form. Loan start date = disbursal date. The form asks for the **first EMI date** (suggested: start + 1 month) and counts EMIs already paid from today's date (editable), then works out the balance today (editable) and sends the API `next_due_date` = first EMI + paid months; the API itself is unchanged. **Last EMI:** the schedule's final installment is what `tenure - 1` EMIs leave of the total (`rules.planned_last_emi`), so it can be a little less or more than the EMI, as lenders do; used only when it is between 0 and 2× the EMI, otherwise the figures disagree and the last one is the plain remainder. A part-repaid loan keeps it while its balance is still exactly N EMIs + that last one. The form shows it as an editable "Last EMI" field (not sent; typing it changes total interest). **Add loan is a 4-step form** (`AddLoanModal`: which loan → terms → where are you now → review; `planOf` turns the answers into `next_due_date`, `installments_paid`, `outstanding_amount`). "Doesn't match my statement?" covers advance EMIs (extra counts as whole EMIs paid ahead, marked paid as of today), prepayment with the same EMI, prepayment with a lower EMI (stored EMI = current one; past EMIs show at it), and missed EMIs (shown overdue). The drawer has **Edit details** (always) and **Fix loan terms** (until a payment). **Record payment → EMI** takes a number of EMIs (`installment_count`; >1 = advance, one EMI payment row each). Follow the pattern in `loans/services.py` (lock the loan row, guard with the expected state, rebuild unpaid installments, write a `LoanPayment` row) and its tests.

### 10.3 Budgets, bank accounts and cards, income, and what an Indian user needs

- **Today:** no accounts table (payment method is a free string, "payment account" is free text on bills and subscriptions), no budgets, and no way to state income except as `Income` transactions. Analytics' savings goal is therefore empty.
- **Proposal A, `accounts` app:** `Account` (kind: savings, current, credit card, debit card, UPI app, wallet, cash; name, institution, **last 4 digits only**; for credit cards: limit, statement day, payment due day). Add an **optional** nullable `account` to transactions, bills, subscriptions, loan payments and bill payments; forms get an optional "Paid from" select. Replace the free-text payment account gradually. Show a balance only if the user chooses to track one (avoid fake precision).
- **Proposal B, `budgets` app:** monthly budgets for overall spending, per category, and for commitments (EMIs, bills, subscriptions), optionally per account. "Budget vs actual" is computed on read from transactions and recurring commitments and shown on the Dashboard and Analytics. Alerts at 80% and 100% once notifications exist.
- **Proposal C, income:** income sources (salary, rent, freelance, interest) with expected monthly amount and day, so "expected vs received this month" and a cash-flow forecast (income minus upcoming EMIs, bills, subscriptions) work. A savings-goal percentage also fills the empty `savings_target` in Analytics.
- **Features an Indian user is likely to want (research and prioritise with the user; verify regulatory points before relying on them):**
  - UPI-first payment methods; credit-card cycle (statement date, due date, minimum due, utilisation, rewards); a "month" that starts on salary day instead of the 1st.
  - One "committed outflow" view: EMIs + bills + subscriptions + insurance premiums + SIPs.
  - Rent and HRA receipts; tax helpers (80C, 80D, advance-tax and ITR dates, Form 16 and 26AS as documents).
  - Gold (physical and digital), chit funds and committees, money lent to or borrowed from family and friends ("udhaar" ledger), splitting expenses with family or friends, cash tracking.
  - Vehicle upkeep (insurance, PUC, service, FASTag), school fees, festival and wedding budgets.
  - Hindi and other languages; reminders by WhatsApp or SMS (SMS in India needs DLT registration; check current TRAI rules).
  - Getting data in: CSV or PDF **statement import** is the realistic first step. The regulated route is the RBI **Account Aggregator** framework (consent-based, needs an authorised partner): research cost and onboarding. Do not read SMS.
  - Compliance to research: India's Digital Personal Data Protection Act 2023 (consent, deletion, breach duties); never store card numbers, CVV or PINs.
- **Ask the user:** build accounts before budgets? Is "income" a goal or optional? Which Indian features are must-have for launch?

### 10.4 Investments

- **Today:** nowhere to save them.
- **Proposal:** an `investments` app. `Holding` (type: mutual fund, stock, ETF, FD, RD, PPF, EPF, NPS, gold, bond, real estate, other; name, institution, units, amount invested, **current value entered by the user with an "as of" date**, start and maturity dates, reference interest rate for FD/RD), an `InvestmentTransaction` ledger (buy, sell, SIP, dividend, interest, maturity), and SIP schedules that can raise reminders. A **net worth** page then needs only: investments + account balances − loans outstanding (loans are already computed). Analytics gets an asset-allocation view.
- **Research:** price data. AMFI publishes mutual-fund NAVs daily; stock prices need licensed data (NSE/BSE or a vendor) so start with manual values. Importing mutual-fund holdings from CAMS/KFintech consolidated statements. Returns (XIRR) are a different calculation from loan interest: **ask the user** whether it is allowed. SEBI rules: show information only, never give investment advice.

### 10.5 PostgreSQL: credentials and looking inside the database

- **The only database is Supabase staging** (project dueless-staging, Mumbai). The app connects through the Session pooler as the limited role `dueless_app`, which owns schema `dueless`. Its password is only in `backend/.env` (`DATABASE_URL`) and `~/.pgpass` (mode 600). The Supabase admin login is kept by the user, not on disk. Never write a password into the repo.
- **Look inside:** the Supabase dashboard (Table Editor, SQL Editor), or from `backend/` with the venv on: `python manage.py dbshell` needs `psql`, which is no longer installed, so use `python manage.py shell` (the models) instead.
- **Tables today:** `accounts_user`, `workspaces_workspace`, `workspaces_workspacemember`, `transactions_transaction`, `loans_loan`, `loans_loaninstallment`, `loans_loanpayment`, `subscriptions_subscription`, `bills_bill`, `bills_billpayment`, `insurance_insurancepolicy`, `insurance_premiumpayment`, `investments_holding`, `investments_investmenttransaction`, `documents_document`, `documents_workspacestorage`, `reminders_reminder`, plus Django's `auth_*` and `django_*` tables. Analytics and Dashboard have no tables.
- **Through Django:** `python manage.py showmigrations`, `python manage.py sqlmigrate loans 0003`, `python manage.py shell`. The models in each app's `models.py` are the source of truth.

### 10.6 Test and production databases (and staging)

- **Today:** Supabase staging serves local development and staging. Tests use a fresh Postgres per GitHub Actions run and never touch Supabase. The database is chosen only by the `DATABASE_URL` environment variable, and the settings module by `DJANGO_SETTINGS_MODULE` (`dev`, `test`, `prod`).
- **Proposal (four environments):**
  1. **Local:** the laptop runs the app against Supabase staging (no local database).
  2. **Test/CI:** a fresh database per run (a Postgres service container in GitHub Actions). Never reused.
  3. **Staging:** its own RDS instance, its own S3 bucket, its own Google OAuth client, its own secrets and encryption key, filled with fake data. Browser (Playwright) runs go here, never to production.
  4. **Production:** its own RDS (backups with point-in-time recovery, deletion protection, Multi-AZ later), no direct access from laptops (use SSM or a bastion).
- **Rules:** never run tests or e2e against staging or production; migrations run as a deploy step; test a backup restore before launch; never copy real user data into staging without anonymising it; separate `FIELD_ENCRYPTION_KEY` per environment.
- **Ask the user:** one AWS account with two environments, or a separate account for production (recommended)? Is the AWS account older or newer than 15 July 2025 (decides which free-tier rules apply to RDS; open question from the design doc)?
- Useful to add: a `manage.py seed_demo` command so development data does not need entering by hand, and a dedicated database for e2e runs.

### 10.7 Documents: where files go, and how a user sets up Google Drive the first time

- **Default for everyone, no setup:** "Dueless storage" (local disk in development; S3 in production once `DOCUMENT_STORAGE=s3` and the bucket exist). "Google Docs" is not used: the feature uses the **Google Drive API** and stores ordinary files (PDF, images, Office files), not Google Docs files.
- **What the user does (built, never run against real Google):** Documents > **Storage** > "Connect Google Drive" > Google's consent screen (they pick an account and see that Dueless asks only for files it creates, plus their email) > they return to Documents with a "Google Drive connected" message > press "Use Google Drive". New uploads then go to `Dueless/<Category>/` and `Dueless/Loans/<loan>/` in their Drive. Files uploaded earlier stay where they were. "Disconnect" revokes access. Only a workspace owner or admin can change it.
- **What the developer must do once before it can work (not done):**
  1. Google Cloud: create a project, enable the **Google Drive API**.
  2. OAuth consent screen: app name, scopes `drive.file` and `email`; add test users while in Testing. **Publish it before real users arrive: in Testing mode Google expires refresh tokens after 7 days.** Check whether Google requires app verification for these scopes (`drive.file` is not one of the restricted Drive scopes; confirm against Google's current documentation).
  3. Create an OAuth client of type **Web application**; add the authorised redirect URI `<API origin>/api/v1/storage/google/callback` (development: `http://localhost:8000/api/v1/storage/google/callback`).
  4. Set `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `FRONTEND_URL`, and in production `FIELD_ENCRYPTION_KEY`.
  5. Run one real connect, upload, download and delete with a real Google account.
- **S3 setup (not done):** a private bucket with "block public access" and default encryption; a CORS rule allowing `PUT` and `GET` from the app's origin (browsers upload straight to S3); an IAM role for the app limited to the `documents/` prefix; a lifecycle rule that removes unfinished uploads; set the env vars; run one real upload.
- **Open points:** the privacy text must say Drive files pass through Dueless's server. For a family workspace the files sit in the Drive of whoever connected it (a shared-documents problem to design). Other providers (OneDrive, Dropbox) could use the same `Storage` interface. Mobile needs its own OAuth client type or an in-app-browser flow.

### 10.8 Server-driven UI and one API for web and mobile

- **Goal (user):** one backend for the web app and a future mobile app, and a UI that the backend can steer: which form fields, dropdown options, charts, components, colours and fonts to show.
- **Where we are:** the API is already shared (`/api/v1`, one response envelope, snake_case). But **auth is a session cookie plus CSRF, which only suits browsers**, and **every option list, form layout, label, colour and chart layout is hardcoded in the frontend**. The server validates the same enums again, so the lists exist twice.
- **Hardcoded option lists to move first** (`frontend/src/features/*/constants.ts`): expenses (expense and income categories, payment methods, sort options); loans (loan types, payment methods, payment kinds, part-payment modes); subscriptions (categories, frequencies, statuses, payment methods, reminder timings, status filters); bills (categories, frequencies, payment methods, statuses); reminders (categories, priorities, statuses, repeat, notification); documents (categories, accepted file types, upload limit); analytics ranges; dashboard periods. Also the theme tokens (`src/styles/theme.css`), brand colours in the subscription logo, and the chart palette (`shared/lib/chart.ts`).
- **Four levels of "server-driven" (choose deliberately):**
  1. **Metadata (cheap, soon):** `GET /meta` returns all option lists with labels, order and icons, limits (upload size), feature flags and currencies, cacheable by version. Removes the duplication and works for mobile at once.
  2. **Form schemas (medium):** `GET /forms/{name}` returns fields (key, type, label, required, option source, validation, help text, conditional display, defaults), **generated from the same DRF serializers** so validation has one source. A generic form renderer on web and mobile, with a "custom screen" escape hatch for complex flows (the loan payment dialog, file upload).
  3. **Theme tokens (cheap):** `GET /theme` returns colours, fonts, radii, spacing for CSS variables on web and a native theme on mobile; dark mode; per-tenant branding if ever wanted. Fonts need bundling or downloading and caching.
  4. **Screen layouts (true server-driven UI, expensive):** the server returns a tree of components with data bindings and actions; each client has a registry of renderers and ignores unknown components; versioned with a `min_client_version`. Needs matching design systems on web and mobile, preview tooling, accessibility and offline handling. Worth it mainly when app-store review makes mobile releases slow, or for A/B tests.
- **Research to do:** current Apple and Google store rules on remotely changing app behaviour (configuration and data are fine; downloading executable code is not: verify the current wording); how Airbnb, Lyft and Shopify do it; Flutter's remote widgets; JSON Schema with UI schema (react-jsonschema-form); charts as a spec (type, series, axes) with data, never pixels.
- **Suggested path:** do levels 1 and 3 soon, level 2 for simple CRUD forms once the first mobile screens exist, and **defer level 4** until there is a real mobile app and a concrete need.
- **API work needed for mobile whatever the UI approach:**
  - Token auth (short-lived access token plus refresh token, rotated, stored in Keychain or Keystore) beside the session cookie; CSRF only for cookie auth; a device/session table (it also powers "Active sessions" in Settings).
  - OpenAPI schema (`drf-spectacular`) and generated TypeScript, Swift and Kotlin types; a versioning and deprecation policy; an `X-App-Version` header with a minimum supported version.
  - File downloads currently rely on the browser cookie: mobile needs a short-lived signed-URL endpoint.
  - Push notifications (FCM and APNs) built on reminders; deep links; the user's time zone sent by the client (everything is UTC today); a decision on offline support and sync conflicts.
  - Keep the "expected state" guards on every payment call: they already make retries safe.
- **Mobile technology to research and decide with the user:** an installable web app (PWA) as the cheapest first step; React Native with Expo (shares TypeScript, Zod and TanStack Query with the web app); Flutter; native.

### 10.9 Suggested order (to confirm with the user)

0. **Next up (decided 10 Dec 2026): Subscriptions, then Bills, for Indian households (10.11).**
1. Settings, token auth and sessions: removes the last fake buttons and unblocks mobile.
2. Loan "Change EMI", settlement amount on close, balance adjustment (10.2): small, asked for explicitly.
2a. Attach files inside every form (10.10): do it before building more forms, so Accounts, Insurance and Investments get it from the start.
3. `GET /meta` and `GET /theme`, plus the OpenAPI schema (10.8, levels 1 and 3): do this **before** adding more forms, so new option lists are not hardcoded in a ninth place.
4. Accounts (banks, cards), income, budgets (10.3): the largest user-facing gain.
5. Insurance with family members (10.1).
6. Investments and net worth (10.4).
7. Environments: Docker, CI, staging, then real S3 and Google Drive setup (10.6, 10.7).
8. Server-driven forms (level 2) and the mobile app.

### 10.10 Attach files inside every form (added by the user, not started)

- **Goal (user):** wherever the user fills in details (Loans, Insurance, Bills, Subscriptions, Expenses and so on), the form also lets them attach files in the same step. Those files also appear in the Documents section. No separate "fill details, then go to Documents and upload" second step.
- **Done for Insurance (13 Dec 2026, not committed):** `Document.insurance_policy` (nullable FK, SET_NULL, same-workspace check, `?insurance_policy=` filter) and a "Documents" panel in the policy drawer, like loans. Investments, Bills, Subscriptions and Expenses still have no link; the Documents page does not yet label a file with its policy name.
- **Today:** Documents is a separate page with its own upload form. The only link to another record is a nullable `loan` foreign key on `Document` (agreement, sanction letter, foreclosure receipt), shown in the loan's `LoanDocumentsPanel`. Bills, subscriptions, expenses and reminders have no link. The upload goes through `UploadModal` in the Documents feature.
- **Proposal:**
  - Backend: replace the one-off `loan` FK with a way for a document to point at any record (either one nullable FK per type, as `loan` does now, or a generic link of record type + record id). Whichever is chosen, validate that the target belongs to the same workspace (IDOR rule in section 5) and keep existing loan links working through a migration. Documents list gains a filter by linked record and shows "linked to ...".
  - Frontend: one shared "Attach files" field in `shared/ui` (drag and drop, file list, per-file progress and remove). It lives in `shared/` because features may not import other features (ESLint rule). Each form passes the document category (Loan, Insurance, Bill, and so on) so the user does not pick it. Documents page shows the same files, labelled with the record they belong to.
  - Flow: a document needs the record's id, so on submit create the record first, then upload the files. If an upload fails, keep the record, show which files failed and let the user retry; never lose what the user typed. Edit forms show existing files and allow adding or removing.
  - Reuse everything already built: file type and size checks, storage choice (local, S3, Drive), expiry date, download links.
  - Tests: link isolation across workspaces, roles (viewer cannot attach), query counts, behaviour when the linked record is deleted (today `SET_NULL` for loans; decide whether files stay in Documents), and the partial-failure path in a browser run.
- **Ask the user:**
  - Which sections first? Suggested: Loans, Bills, Subscriptions, then Insurance when it is built.
  - When a record is deleted, should its files stay in Documents or be deleted too?
  - Should each attached file also get an expiry date in the form (useful for insurance renewals and ID documents)?
  - One file or many per form? Maximum size per file (the Documents upload limit applies today)?

### 10.11 Subscriptions and Bills for Indian households (next, decided 10 Dec 2026)

No new tab is needed. Where a payment goes: repaying borrowed money = **Loans**; a fixed plan chosen and paid upfront (prepaid recharge, OTT, gym, prepaid broadband, DTH) = **Subscriptions**; money owed by a date, set by someone else or a fee (electricity, piped gas, LPG, rent, maintenance, school/college/tuition fees, maid, postpaid mobile, insurance premiums, and SIP/RD/PPF contributions for now) = **Bills**; a one-off spend = **Expenses**; a date with nothing to pay (FD or bond maturity, passport) = **Reminders**. Investments and Insurance become their own tabs later.

Build in this order:
1. **Subscriptions (built 11-13 Dec 2026, not committed):** cycle of every N days/weeks/months (`frequency` "Custom"; 28/56/84/365-day recharges), account or consumer number, who it is for (free text with chips, incl. Friend), end date, free trial (status Trial; "first charge on" is the renewal date), presets (Recharge, WiFi, DTH, OTT, Gym). The Add form is now a 3-step wizard like Loans, and suggests the next renewal date from the start date and cycle. Late payment keeps the cycle (next date counts from the old due date), by the user's decision. Migration `subscriptions.0002` is applied to staging. `ruff`, `tsc`, `eslint` clean; a 17-step Playwright run against the real app passed (script was in the scratchpad, not the repo); **the new backend tests have not run yet (they run on GitHub Actions on push).** Not built: a separate "auto-debit vs pay manually" flag, a trial-cost field (the Rs 1 mandate).
2. **Bills:** the same, plus reminder timing (1/3/7/30 days before, as Subscriptions have), every 2 months, pause months (school van in holidays), a fixed number of payments (coaching instalments, RD, chit fund), custom due dates with their own amounts (school term fees, property tax), and wording for variable amounts ("usual amount; enter the actual when paying"). Presets: Electricity, Piped gas, LPG, Rent, Maintenance, School fee, Tuition, Maid, Insurance, SIP.
3. **Investments tab (built 13 Dec 2026, not committed):** `investments` app (`Holding` + `InvestmentTransaction` ledger; kinds: mutual fund, stock, ETF, FD, RD, PPF, EPF, NPS, bond/SGB, gold, chit fund, real estate, other). Current value is typed by the user with an as-of date (no price feed, no advice). Gain = value + withdrawn + earned - invested, **not annualised: XIRR was not built** because the handoff asks the user first. Repeating instalment (SIP, RD, PPF, chit) with "record instalment", mark closed, 3-step add form, drawer with the ledger, allocation donut, instalments in the Dashboard's Upcoming payments. Migration `investments.0001` applied to staging. Not built: net worth (needs accounts), price import (AMFI NAV, CAMS statements), deleting or editing a ledger line, Analytics allocation.
4. **Insurance tab (built 13 Dec 2026, not committed):** `insurance` app (`InsurancePolicy` + `PremiumPayment`). The covered people are free text with chips (like subscriptions' "who is it for"), **not** the `Person` model proposed in 10.1. Types: health, term life, life/endowment, vehicle, home, travel, other. Premium frequency incl. single premium, optional last premium date (term plans), cover end date; "mark premium paid" advances the premium and extends renewing policies. Premiums are in the Dashboard's Upcoming payments, so nothing is entered twice. Migration `insurance.0001` applied to staging. Not built: claims, 80C/80D tagging, `Person` records, NCB/IDV fields, attaching the policy file in the form (10.10), Analytics commitments.

The user keeps a fuller catalogue (53 entries with tab, cycle and amount type) in a private Claude doc, "Dueless: where each payment goes".
