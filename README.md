# Dueless

Dueless keeps a household's money commitments in one place: what you spend, what you owe and when it is due. It covers expenses, loans and EMIs, subscriptions, bills, reminders and documents, and a dashboard and analytics are built from those records.

It is built for Indian households first: rupee amounts, EMIs, prepaid recharges, school fees and yearly deadlines such as PPF by 31 March.

**Status:** every page except Settings runs on the real API and database. Settings is still frontend only (see [What is not built yet](#what-is-not-built-yet)).

## How the app works

```mermaid
flowchart LR
    A[Sign up] --> B[Personal workspace created]
    B --> C[Add records:<br/>expenses, loans, subscriptions,<br/>bills, reminders, documents]
    C --> D[Server works out status:<br/>Upcoming, Due soon, Overdue, Paid]
    D --> E[Record a payment]
    E --> F[Next due date moves forward<br/>or the loan schedule is rebuilt]
    F --> D
    C --> G[Dashboard and Analytics<br/>read every record]
```

1. **Sign up** with name, email, phone number and password. Dueless creates a personal workspace, and every record belongs to that workspace (family workspaces come later).
2. **Add what you pay.** Each kind of commitment has its own tab (see [Which tab to use](#which-tab-to-use)).
3. **Dueless works out the status** of each item on the server every time it is read: Upcoming, Due soon, Overdue or Paid. Statuses are never stored, so they are always current.
4. **Record a payment** when you pay. A repeating bill or subscription moves to its next due date. A loan marks the EMI paid, or rebuilds its schedule after a part payment.
5. **The Dashboard and Analytics** add everything up: what is due this week, where the money went, and what you are committed to each month.

## Which tab to use

Ask what the money is doing. The first answer that fits is the tab.

| The money is... | Tab | Examples |
| --- | --- | --- |
| Repaying borrowed money | **Loans** | Home, car, personal or education loan, no-cost EMI |
| A fixed plan you chose and paid upfront | **Subscriptions** | Prepaid recharge, OTT, gym, cloud storage |
| Owed by a date, set by someone else or charged as a fee | **Bills** | Electricity, rent, school fee, maid, insurance premium, SIP |
| A one-off spend or income | **Expenses** | Groceries, a meal, salary |
| A date with nothing to pay | **Reminders** | Passport renewal, FD maturity |
| A file to keep | **Documents** | Loan agreement, policy, ID proof |

Investments (SIP, bonds, FD, PPF) and Insurance are planned as their own tabs. Until then, a regular contribution or premium goes in Bills, and a maturity or interest date goes in Reminders.

## Features

### Dashboard
Summary cards, an expense trend, spending by category, upcoming payments across loans, subscriptions and bills, recent activity and documents about to expire.

### Expenses
- Income and expense entries with category, merchant, payment method, date and notes
- Search and filters (category, type, payment method), paged on the server
- Spending trend, category breakdown and CSV export

### Loans and EMIs
- **A guided Add Loan form in four steps:** which loan, its terms, where you are now, and a review.
- **EMI, interest rate and total interest fill each other in.** Type any one and the others are worked out with the reducing-balance method banks use.
- **The last EMI can differ** from the regular EMI, matching the lender's papers.
- **Running loans:** enter the first EMI date and Dueless counts the EMIs already paid and marks them Paid in the schedule. If your statement balance differs, say whether the extra was EMIs paid in advance or a prepayment.
- **Full EMI schedule** from #1 to the last EMI, each marked Paid, Due soon, Upcoming or Overdue.
- **Record payment:** pay one EMI or several in advance, make a part payment (lower EMI or finish sooner), or close the loan with an optional foreclosure fee.
- **Edit details** (name, lender, rate, notes) at any time. **Fix loan terms** (amounts, EMI, tenure, dates) until the first payment is recorded, after which the terms are locked.

### Subscriptions
- List and grid views, search, category and status filters
- Weekly, monthly, quarterly or yearly renewals, with trial, paused and cancelled states
- Mark as paid moves the renewal date forward; reminder timing from 1 to 30 days before
- Upcoming renewals and a yearly spending projection

### Bills and Payments
- One-time, weekly, monthly, quarterly, half-yearly or yearly bills
- Mark as paid records the actual amount and moves the bill to its next due date
- Overdue and due-soon highlighting, filters, sorting, duplicate and CSV export

### Reminders
- List view and a monthly calendar with a day agenda
- Priority, repeat, snooze and mark complete (a repeating reminder creates its next one)
- Notification preference is saved; alerts are not sent yet

### Documents
- Upload by drag and drop, with categories, expiry dates and an optional link to a loan
- Files are checked by type and content before they are stored
- Storage on the server's disk today; Amazon S3 and Google Drive storage are written but not yet tried against the real services

### Analytics
- Income, expenses and savings over a chosen date range
- Where the money goes, change by category against the previous period, a 12-month trend
- Recurring commitments from loans, subscriptions and bills, and a CSV report

### Across the app
- Light, dark and system themes
- Layouts for phone, tablet and desktop (tables become cards on phones)
- Keyboard-friendly dialogs, drawers and menus with screen-reader labels
- Loading, empty and error states, and toast messages

## What is not built yet

- **Settings:** profile save, change password, active sessions and Delete account only change the browser. Delete account does not delete anything on the server.
- **Notifications:** reminders and due dates send no email or push alerts yet.
- **Sign-in options:** Google sign-in, mobile OTP, password reset and email verification.
- **Family workspaces:** the data model supports them, but there is no way to invite people yet.
- **Planned tabs and fields:** Investments, Insurance, recharge cycles of N days, custom fee schedules, pause months and account numbers. The order is in the roadmap below.

## Tech stack

| Part | Built with |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI, TanStack Query, React Hook Form + Zod |
| Backend | Django 5.2, Django REST Framework, PostgreSQL 16, Argon2 password hashing |
| Data | PostgreSQL on Supabase (Mumbai) for local development and staging. Tests run on GitHub Actions with a throwaway database |

## Getting started

Requirements: Python 3.12, Node.js 20 or newer, and a Supabase database URL for `DATABASE_URL`. No local database is needed.

```bash
# 1. Backend
cd backend && python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements/dev.txt
cp .env.example .env          # set DJANGO_SECRET_KEY and DATABASE_URL; never commit .env
python manage.py migrate
CORS_ALLOWED_ORIGINS=http://localhost:3100 CSRF_TRUSTED_ORIGINS=http://localhost:3100 \
FRONTEND_URL=http://localhost:3100 python manage.py runserver 8000

# 2. Frontend (second terminal)
cd frontend && npm install
cp .env.example .env.local    # NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1
npm run dev -- -p 3100        # http://localhost:3100
```

Checks:

```bash
cd backend && ruff check . && ruff format --check .
cd frontend && npx tsc --noEmit && npx eslint
```

The backend tests run on GitHub Actions on every push to `main` and every pull request, against a throwaway Postgres that exists only for that run. They need `TEST_DATABASE_URL` and refuse to run against Supabase, so they never touch real data.

## Project structure

```
backend/
  config/            settings (base, dev, test, prod) and URL routing under /api/v1
  apps/
    accounts/        users, sign-up, login, sessions
    workspaces/      workspaces, members and the shared tenancy layer
    transactions/    expenses and income
    loans/           loans, EMI schedule rules, payments
    subscriptions/   subscriptions and renewals
    bills/           bills and bill payments
    reminders/       reminders, snooze, repeats
    documents/       uploads and storage (local, S3, Google Drive)
    dashboard/       the overview
    analytics/       reports
frontend/
  src/
    app/             routes: (app)/ is the signed-in area, (auth)/ is login and sign-up
    features/        one folder per tab: page, components, api.ts, hooks.ts, types.ts
    shared/          design-system components, layout, API client, theme
docs/                handoff notes and architecture
```

Each backend app keeps reads in `selectors.py`, writes and business rules in `services.py`, and thin API views in `api/`. Each frontend feature talks to the server only through its `api.ts`. Features never import each other; ESLint enforces this.

More detail: [backend/README.md](backend/README.md) (API endpoints), [frontend/README.md](frontend/README.md) (styling and data layer), [docs/HANDOFF.md](docs/HANDOFF.md) (current state and backlog) and [docs/architecture/phase-0-architecture.md](docs/architecture/phase-0-architecture.md) (full design).

## Roadmap

| Stage | Scope |
| --- | --- |
| Done | Accounts, Expenses, Loans, Subscriptions, Bills, Reminders, Documents (local storage), Dashboard, Analytics |
| Next | Subscriptions and Bills for Indian households: recharge cycles of N days, account numbers, who an item is for, presets, fee schedules, pause months |
| Then | Settings on the server; Investments and Insurance tabs; email and push reminders |
| Later | Google sign-in and mobile OTP, family workspaces, a mobile app, paid plans, deployment on AWS |
