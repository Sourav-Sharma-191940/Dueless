# Zorvo frontend

Next.js (App Router) + Tailwind CSS v4. The UI runs on built-in sample data until a backend is configured.

## Run

```bash
npm install
cp .env.example .env.local   # optional; leave NEXT_PUBLIC_API_BASE_URL empty for sample data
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

Each feature's `api.ts` is the only place that knows where data comes from. With `NEXT_PUBLIC_API_BASE_URL` unset it returns sample data from `data.ts`; once set, it calls the backend and the UI is unchanged. Fixture writes are held in the React Query cache and are not persisted across reloads.

## Module boundaries (ESLint)

`app/` may import `shared/` and a feature's `index.ts`. `features/` may import `shared/` only, never another feature. `shared/` never imports features.
