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
2. Apply the schema: paste each file in `supabase/migrations/` into the SQL editor in order (`0001` to `0003`), or run `supabase db push` with the CLI (it applies them in order).
3. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project settings, API). The anon key is public by design; RLS protects the data.
4. Authentication, Providers, Email: keep **Confirm email** switched on, and set **Email OTP length** to 6. Sign-up depends on it: nobody is let in until they enter the 6-digit code from their email. Then, in Authentication, Email Templates, open **Confirm signup** and put the code in the message with `{{ .Token }}` (the default template only has a link). For example: `Your TaskFlow AI code is {{ .Token }}`. If "Confirm email" is off, sign-up refuses with a message instead of letting people in unchecked. "Forgot password?" on the log-in page sends the default **Reset Password** email, which carries a link, so that template needs no change. Do add `<your site>/reset-password` (and `http://localhost:5173/reset-password` for local testing) to Authentication, URL configuration, Redirect URLs: the link only comes back to a page that is on that list.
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
7. The robot check (the last step of sign-up) uses Cloudflare Turnstile:
   - In the Cloudflare dashboard, Turnstile, add a widget for your site's domain (add `localhost` to test locally). Put its **site key** in `.env` as `VITE_TURNSTILE_SITE_KEY` (it is public by design).
   - Deploy the checking function and give it the **secret key** (server only, never `VITE_`):
     ```bash
     supabase functions deploy verify-human
     supabase secrets set TURNSTILE_SECRET_KEY=...
     ```
   - Without the site key, sign-up shows "the robot check is not set up" and lets nobody through. Cloudflare publishes dummy keys for testing (site key `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA`, which always pass); never use them in production.
8. `npm run dev`.

## Deploy to Cloudflare Pages

1. Push to GitHub.
2. Cloudflare Pages, Create project, connect the repo.
3. Build command `npm run build`, output directory `dist`.
4. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_TURNSTILE_SITE_KEY`.
5. `public/_redirects` already routes all paths to `index.html` for React Router. Pages serves over HTTPS.
6. In Supabase, Authentication, URL configuration: add the Pages URL as the site URL.

## Sign-up, Terms of Service and the robot check

Creating an account goes through three gates, in this order:

1. **Terms of Service.** The form has a box to tick, with a link to the full text at `/terms` (public, opens in a new tab). "Create account" stays off until it is ticked, and the backend refuses to create an account without it. The agreement (version and time) is stored on the account itself. The text lives in `src/features/legal/termsContent.ts`, taken word for word from `TaskFlow AI - Terms of Service.pdf` (ReelEase, ATF AI Challenge prototype terms).
2. **Email code.** Creating the account emails a 6-digit code, and a panel asks for it. Nobody is signed in yet, and logging in before confirming opens the same panel again (with a fresh code). The code is single-use and expires; Supabase sets the lifetime.
3. **Robot check (online version only).** After the code is entered, a "not a robot" test must pass. The code and the check result are then sent together. Only then is the person signed in. Demo mode has no server to run such a test, so it has none: the sixth digit goes straight to checking the code.

The Terms are part of the **sign-up form only**. Logging in never shows them, so accounts that were not made with the form (the seeded test account, the demo account) go straight into the app. That includes accounts first created through Google, GitHub or Discord, which skip the form: if you want the Terms to apply to them too, add a line or a step to that button, because nothing asks them now.

**Changing the Terms:** edit `termsContent.ts`, then change `TERMS_VERSION` and `TERMS_UPDATED` in `src/lib/terms.ts`. New sign-ups record the new version. Nobody who already has an account is asked again.

**Keep the Terms true to the build.** They name the providers the prototype uses (Supabase for sign-in and storage, OpenAI and Google Gemini for AI, Render and Vercel for hosting, Google Calendar as an optional integration). If the real stack differs, update the Terms and the version rather than leaving them wrong.

**Before any broader launch,** the Terms themselves say a standalone Privacy Policy will be published first. They are written for the prototype and challenge evaluation, not for a commercial service.

**Limits to know about.**
- Agreement is saved as Supabase user metadata, which the signed-in person can edit about themselves. It is a record that they agreed, not tamper-proof evidence. If you need that, record acceptances in an insert-only table.
- Supabase's public endpoints can still be called directly, so the code and robot check are enforced by this app and the `verify-human` function, not by Supabase itself. For stronger protection, also switch on Supabase's built-in CAPTCHA protection (Authentication, Attack Protection) and pass a token on sign-up and log-in.
- **Demo mode** has no mail server. The sign-up code panel shows the code on screen, and the forgot-password panel shows the link, and both say so. That protects nothing; it exists so the whole flow can be tried without a server.

### Forgot password

On the **log-in page only**, "Forgot password?" opens a panel: enter the email and a **reset link** is emailed. The link opens `/reset-password` in the app, where the person chooses a new password, then logs in with it. Someone with no account at that email sees the same screens, so the panel cannot be used to find out who has one.

- The link works once and for a short time (online, Supabase decides how long). Used, expired, made-up or missing links all show "This link has expired", with no way to set a password.
- Being logged in is not enough to change a password on that page: only arriving from the emailed link is. (Changing a password while logged in is in Settings, and asks for the current one.)
- The reset does not log anyone in. When it is done the link's own short session is ended and the person logs in with the new password.

### The twin, ORA, and calling it by name

The assistant is called **ORA**. Its name and its picture (the name in letters) are fixed: users cannot rename it or change its picture, so Settings, Your Twin only shows them. What a user can choose there is **Respond when I say its name**, which lets the floating assistant button react when it is called. It needs no server, so it works in demo mode too. When it hears the name, the gradient ring comes out round the button for a few seconds. **It never opens the chat**: that only happens when the button is pressed.

- **Off until the user turns it on**, one device at a time (the choice is kept in that browser). It needs microphone permission. If the browser refuses, the switch goes back off and says why.
- It uses the browser's own speech recognition (Web Speech API), which exists in Chrome and Edge. In those browsers the speech is processed by the browser maker's online service, not by TaskFlow. TaskFlow keeps and sends nothing: each piece of speech is compared with the name and dropped. The switch says so.
- It listens only while the TaskFlow tab is in view, and pauses while the chat is open (the chat's own dictation needs the microphone).
- A recogniser has no way to know the word ORA, so it writes down whatever it sounds like. "Aura" is exactly how it sounds, and is what you will usually get, so ORA, Aura, Orah, Ohra, Oura and Orra all count (`WAKE_NAMES` in `src/lib/wakeWord.ts`). They must be a whole word on their own: "tea or a coffee" never wakes it. While Settings is open, the switch shows what the browser just heard, so a word that is being written some other way is easy to see and add.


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
| Terms of Service before sign-up, 6-digit email code, robot check | Built. Demo mode: works, with an on-screen code and no robot check. Online: needs steps 4 and 7 above, not verified end to end against a real project |
| Forgot password (log-in page only): emailed reset link, then a page to choose a new password | Built. Demo mode: works, with the link shown on screen. Online: needs the redirect URL in step 4, not verified end to end against a real project |
| Calling the twin by name (opt-in, per device) | Built. Checked with a stand-in speech recogniser in a real browser, not with a real microphone. Needs Chrome or Edge and microphone permission |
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
