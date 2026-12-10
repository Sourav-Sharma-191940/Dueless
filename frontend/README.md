# Dueless frontend

Next.js (App Router) + Tailwind CSS v4. Talks to the Dueless API in [`../backend`](../backend).

> **Migration in progress.** Auth and Expenses use the real API. Loans, Subscriptions, Documents, Bills, Reminders, Analytics, Settings and the Dashboard still show built-in sample data (`data.ts` in each feature) and are being connected one at a time. A feature is done when its `data.ts` fixtures are deleted.

## Run

```bash
npm install
cp .env.example .env.local   # NEXT_PUBLIC_API_BASE_URL must point at a running API
npm run dev
```

| Script | Purpose |
| --- | --- |
| `npm run lint` | ESLint, including the module-boundary rules |
| `npm run typecheck` | TypeScript check |
| `npm run check:theme` | Fails if the browser theme colours drift from `theme.css` |
| `npm run format` | Prettier (with Tailwind class sorting) |

## Structure

```
src/
  app/        Routes only. Each page renders one feature; globals.css wires theme into Tailwind
  features/   dashboard, expenses, loans, subscriptions, documents, bills, reminders, analytics
              Each: <Name>Page.tsx, components/, data.ts (sample data + types), api.ts, hooks.ts, index.ts
  shared/     ui/ (design-system components), layout/, lib/ (api client, format, chart), theme/, config/
  styles/     theme.css: the single source of truth for colours, type scale, radii, shadows
```

## Styling rules

- **Tokens live in `src/styles/theme.css`.** Tailwind's default palette, sizes, radii and breakpoints are disabled in `globals.css`, so every class resolves to a token.
- **No literal colours in components.** Use `bg-primary`, `text-muted-foreground`, etc. Chart colours come from `shared/lib/chart`; third-party brand colours are `--brand-*` tokens.
- **Use the shared components** (`Button`, `Card`, `CardButton`, `Badge`, `DataTable`, `FormModal`, `DetailsDrawer`, `Toolbar`, ...) instead of raw `<button>`/`<input>` plus long class strings. Add a variant to the shared component when a pattern repeats.
- **Inline `style` only for values computed from data** (chart heights, progress widths, conic gradients).

## Data layer

Each feature's `api.ts` is the only place that knows where data comes from. It calls the API through `shared/lib/api/client.ts`, which handles cookies, CSRF, the `X-Workspace-Id` header, snake_case/camelCase conversion, error shaping and the "session ended" redirect. Lists the server pages (`requestWithMeta`) are fetched a page at a time; small collections use `requestAll`.

`NEXT_PUBLIC_API_BASE_URL` is inlined into the JavaScript at **build time** (Next.js rule), so set it before `npm run dev` or `npm run build`; changing it later needs a rebuild.

A connected feature has `types.ts` (shapes), `constants.ts` (option lists), `api.ts`, `hooks.ts` and its components, and no sample data. Not-yet-connected features still have the older `data.ts` with fixtures and an `isBackendConfigured` check (always false for now).

## Module boundaries (ESLint)

`app/` may import `shared/` and a feature's `index.ts`. `features/` may import `shared/` only, never another feature. `shared/` never imports features.
