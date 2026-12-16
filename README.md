# TaskFlow AI

A personal to-do app with an AI assistant. Lists, tasks, schedule and reminders, saved online per user, plus an assistant that reads your own data, drafts changes, and applies them only after you approve.

Stack: React, TypeScript, Vite, Tailwind CSS, React Router, Supabase (Auth, PostgreSQL, Row Level Security, Edge Functions), Vitest, React Testing Library, Playwright. Hosting target: Cloudflare Pages.

## Two ways to run it

| Mode | When | What you get |
| --- | --- | --- |
| **Demo** | `VITE_SUPABASE_*` not set | Works instantly. Data lives in this browser only. The assistant is a basic command helper, not a model. Clearly labelled in the UI. |
| **Full** | Supabase configured | Real accounts, data synced across devices, RLS enforced, AI assistant through a server-side function. |

```bash
npm install
npm run dev          # demo mode on http://localhost:5173
```

Demo test account (demo mode only): `demo@taskflow.test` / `TaskFlow-demo-1`, with one list holding open and completed tasks.

## Full setup with Supabase

1. Create a project at supabase.com.
2. Apply the schema: paste each file in `supabase/migrations/` into the SQL editor in order (`0001` to `0004`), or run `supabase db push` with the CLI (it applies them in order).
3. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project settings, API). The anon key is public by design; RLS protects the data.
4. Authentication, Providers, Email: for a quick test, turn off "Confirm email", or keep it on and confirm via the inbox.
   - **Google, GitHub and Discord sign-in** (the icons on the log-in page): in Authentication, Providers, enable each one and paste the client ID and secret from its developer console. In each console, set the callback URL to the one Supabase shows on that provider's page. In Authentication, URL configuration, add `http://localhost:5173/login` and your deployed `https://<site>/login` to the redirect URLs. Until a provider is enabled, its button returns an error from Supabase and signs nobody in. In demo mode the buttons say they need the online version.
5. Create the test account:
   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed
   ```
   This creates `test@taskflow.example` / `TaskFlow-test-1` with a list of open and completed tasks. The service-role key is used only by this local script. Never put it in `.env` with a `VITE_` prefix, in the browser, or in Git.
6. Deploy the assistant function and set its secrets (the model key stays on the server):
   ```bash
   supabase functions deploy ai-assistant
   supabase secrets set ANTHROPIC_API_KEY=sk-ant-... ANTHROPIC_MODEL=claude-sonnet-5-5
   ```
7. `npm run dev`.

## Deploy to Cloudflare Pages

1. Push to GitHub.
2. Cloudflare Pages, Create project, connect the repo.
3. Build command `npm run build`, output directory `dist`.
4. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
5. `public/_redirects` already routes all paths to `index.html` for React Router. Pages serves over HTTPS.
6. In Supabase, Authentication, URL configuration: add the Pages URL as the site URL.

## How security works

- **RLS on every private table** (`lists`, `tasks`, `schedule_items`, `reminders`, `user_settings`, `ai_actions`): select, insert, update and delete are limited to `user_id = auth.uid()`. The `anon` role has no table access.
- **Task ownership is a database constraint.** `tasks (list_id, user_id)` is a composite foreign key to `lists (id, user_id)`, so a task can never point at someone else's list, even through a crafted request. A trigger blocks reassigning `user_id`.
- **Deleting a list cascades to its tasks.** Open-task counts are computed from task rows, never stored.
- **The AI cannot write directly.** The edge function runs with the caller's JWT and the anon key, so every query is filtered by RLS. The model only has read tools and `propose_*` tools; proposals are rows in `ai_actions`. A change happens only when you press Approve, and a proposal is marked `applied` only after the database returns the affected rows. Otherwise it is marked `failed` and the UI says nothing was saved.
- **Secrets:** the model key lives in Supabase function secrets. The browser only ever gets the public anon key.
- **Failed saves are never shown as saved.** The UI state changes only after the service confirms the write.

## What works, and what does not (yet)

| Feature | Status |
| --- | --- |
| Register, log in, log out, session across refresh, protected routes | Works |
| Sign in with Google, GitHub or Discord | Built, not verified end to end: needs each provider enabled in Supabase (step 4). Demo mode says it needs the online version |
| Lists (create, rename, delete with confirmation), tasks (create, edit, complete, reopen, delete), accurate open counts | Works |
| Daily briefing | Works. Built from your real tasks and schedule. With no dates or priorities it says there is not enough information instead of inventing a plan |
| Schedule (day and week), appointments, conflict flags | Works |
| Reminders | Works as **browser notifications while the app is open**, with permission granted in Settings |
| Productivity | Works. Based on completed and open tasks |
| AI chat, natural-language task creation and editing, daily and weekly plans | Needs the Supabase function and a model key (step 6). Not verified end to end until you deploy it with your key |
| Email or phone push reminders | Not built |
| Calendar sync | Not built. Shown as "Not connected" |
| Restaurant and other bookings | Not built. The assistant says it cannot book and gives next steps |

Features that depend on an external provider are labelled in the UI and never claim success.

## Tests

```bash
npm run typecheck
npm test            # Vitest + React Testing Library
npm run test:e2e    # Playwright (npx playwright install first); runs against demo mode
```

Two-account isolation can only be proven against a real Supabase project. To check it: sign in as two users, copy a task id from one, and try `select`/`update`/`delete` on it from the other session. RLS returns zero rows.

## Project layout

```
src/
  app/          providers, router, route guards
  components/   ui primitives, app shell
  features/     auth, lists, tasks, ai-assistant, schedule, reminders, dashboard, productivity, settings, landing
  lib/          validation, dates, briefing, plan (conflicts), supabase client
  services/     Supabase and demo backends, assistant clients
  types/
supabase/
  migrations/   schema, constraints, RLS
  functions/    ai-assistant edge function
tests/          unit/ and e2e/
```

## Submission checklist

- Production URL: _add after deploying to Cloudflare Pages_
- GitHub repository: _add after pushing_
- Test account: see above (create with `npm run seed`)
