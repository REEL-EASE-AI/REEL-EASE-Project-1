# Taskflo

A personal to-do app with an AI assistant. Lists, tasks, schedule and reminders, saved online per user, plus an assistant that reads your own data and does what you ask, right away. You can take it back by saying or typing “undo” within 30 seconds.

**Names.** The product is **Taskflo**. Its assistant is **Taskflo AI (ORA)**: that is how the app, the Terms and the Help panel write it wherever they talk about it. Only the smallest labels (the account menu entry, the chat picture, the wake word "ORA" that is said aloud, the spoken sample) use the short form ORA. The strings are in `TWIN` (`src/features/ai-assistant/twin.tsx`: `name` is "ORA", `full` is "Taskflo AI (ORA)"). Browser storage keys, the demo account (`demo@taskflow.test`) and the package name still say "taskflow": they are identifiers, not text anyone reads, and renaming them would lose saved data.

**Logo.** The logo is the supplied artwork ("New Logo": the stacked mark, and the mark with "TaskFlo" in black letters for light pages and white for dark ones), cut to the logo and scaled, with nothing redrawn or recoloured. The app uses `src/assets/logo/` (`mark.png`, `taskflo-light.png`, `taskflo-dark.png`, shown by `src/components/ui/Logo.tsx`, which picks light or dark from the theme). They are transparent PNGs at three times the size they are shown, so they stay sharp on a high-resolution screen. The tab icon is the mark: `public/favicon.ico` (16, 32 and 48 pixels), `favicon-32.png`, `icon-192.png` (which reminder notifications also show) and `apple-touch-icon.png` for phones, all rendered from the original mark file. To change the logo, replace those files, keep the two lockups the same size so that switching theme moves nothing, and update the proportions at the top of `Logo.tsx`.

Stack: React, TypeScript, Vite, Tailwind CSS, React Router, Supabase (Auth, PostgreSQL, Row Level Security, Edge Functions), Vitest, React Testing Library, Playwright. Hosting target: Cloudflare Pages.

## Two ways to run it

| Mode | When | What you get |
| --- | --- | --- |
| **Demo** | `VITE_SUPABASE_*` not set | Works instantly. Data lives in this browser only. The assistant is a basic command helper, not a model, until you put a model key in `.env.local` (see **Taskflo AI (ORA) with a model**). Clearly labelled in the UI. |
| **Full** | Supabase configured | Real accounts, data synced across devices, RLS enforced, AI assistant through a server-side function. |

```bash
npm install
npm run dev          # demo mode on http://localhost:5173
```

Demo test account (demo mode only): `demo@taskflow.test` / `TaskFlow-demo-1`, with one list holding open and completed tasks.

### Taskflo AI (ORA) with a model

Taskflo AI (ORA) can answer with a real language model: Anthropic (Claude), OpenAI or Google Gemini. Any one key is enough.

1. Copy the names from `.env.example` into a file called `.env.local` in this folder (it is ignored by Git) and give the ones you have a value: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`. Optional: `ORA_PROVIDER` (for example `gemini` or `gemini,openai`) to choose which to use and in what order, and `ANTHROPIC_MODEL`, `OPENAI_MODEL`, `GEMINI_MODEL` (each may list several models, separated by commas, which are tried in order). Gemini defaults to `gemini-flash-lite-latest`: on the key this was built with, the larger Flash models took 45 seconds to over a minute or were refused for demand, which is too slow for a chat. `OPENAI_BASE_URL` points the OpenAI client at another service that speaks the same language. `GEMINI_THINKING` (default `minimal`; `default` turns that off) is how much Gemini reasons before it answers: less is faster. Google's free Gemini tier allows only a few requests a minute: when it is reached the chat says the provider is limiting requests, and works again a minute later.
2. Run `npm run dev` (it restarts by itself when `.env.local` changes). The terminal says which providers it found. In the chat, the "Basic helper" note under the box goes away once a model is answering.

How it works, and what it will not do:
- **The keys never reach the browser.** They are not prefixed `VITE_`, so Vite does not put them in the page; the model is called from the dev server (`server/oraDev.ts`, `server/oraHandler.ts`) and, online, from the Edge function. A guard test fails if a key-shaped string appears in the code, or if a key variable is given the `VITE_` prefix. Never paste a key into a chat, an issue or a commit: if one has been, create a new one and revoke the old.
- **That endpoint answers only this computer.** Another machine, another website, or any name other than localhost is refused, and it limits how many messages it accepts a minute. It exists only under `npm run dev` and `npm run preview`; a production build contains none of it. A static copy of the site has no server to hold a key, so there it is the basic helper. To use a model on a deployed site, use the Supabase setup below.
- **What the model sees.** Each message goes with a short summary of your data: your 60 open tasks due soonest, the last 10 completed, your list names, your schedule from yesterday to two weeks ahead, and your pending reminders (titles, times, lists and priorities; not notes). For anything beyond that it calls tools to read more (in demo mode from a copy the page sends with each message). The provider receives the summary, those results and your messages. It never receives your email address or account details. The summary is what makes it fast: it does not have to ask before it can answer.
- **It does what you ask, and you can undo it for 30 seconds.** The model has no tool that writes your data itself. When you ask it to add, edit, move, complete, reopen or delete a task, make, rename or delete a list, add or delete a schedule event or a reminder, plan your day, or change your display name, working hours or time zone, it records the change (an `ai_actions` row), and the chat makes it straight away through the same data service as the rest of the app. **There is no approve step, deletions included.** The one time it asks first is when what you said could mean more than one thing (you have five events tomorrow and say “delete my event for tomorrow”): it lists them and asks which, changes nothing until you answer, and does it at once when you do. If you were specific (a name, a time, “all of them”), or only one thing fits, it just does it. Say or type “undo” (or “cancel that”, “never mind”, and the like) within 30 seconds and the chat puts the data back as it was: what was added is removed, what was deleted is made again (as a new copy: a task keeps its list, a reminder its task, but ids change), what was edited is set back. After 30 seconds it cannot be undone from the chat, and the undo is lost on a reload. The chat takes a message that is only “undo” itself and does not send it to the model, so it is instant. A change that did not go through (ORA is paused, the task is gone, the connection dropped) is shown as not done, with the reason, and ORA says so. ORA also talks with you: it is a warm, plain-text assistant that uses your first name (the first word of your display name in Settings; nothing else about you, and never your email, is sent to the model provider) and remembers the conversation. The text inside your tasks and notes is data, not instructions, but a language model can be misled, so keep sensitive tasks free of text from people you do not trust. Opening a page of Taskflo or switching light and dark are done at once and change nothing you have stored (`open_page` and `set_theme` in `supabase/functions/_shared/brain.ts`).
- **Inside Taskflo only.** It can do what the app can do, and nothing else: no booking, no email or messages, no other websites, and it cannot read or change your password, email address, account deletion or its own permissions. If asked, it says so instead of pretending. These limits are in its instructions and, more importantly, in what it can propose: a request for anything else has no tool to carry it out.
- **More than one key.** They are tried in the order Anthropic, OpenAI, Gemini (or `ORA_PROVIDER`'s order). If one fails before anything has been proposed (a key turned down, a limit, an outage) the next one answers; a key a provider turned down is not tried again for an hour. A key that was cut short when it was copied (it contains `...`) is skipped, and the terminal says so.

## Full setup with Supabase

1. Create a project at supabase.com.
2. Apply the schema: paste each file in `supabase/migrations/` into the SQL editor in order (`0001` to `0009`; `0008` lets Taskflo AI (ORA) record lists, events, reminder deletions and settings, and `0009` lets the activity log say a change was undone), or run `supabase db push` with the CLI (it applies them in order).
3. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project settings, API). The anon key is public by design; RLS protects the data.
4. Authentication, Providers, Email: keep **Confirm email** switched on, and set **Email OTP length** to 6. Sign-up depends on it: nobody is let in until they enter the 6-digit code from their email. Then, in Authentication, Email Templates, open **Confirm signup** and put the code in the message with `{{ .Token }}` (the default template only has a link). For example: `Your Taskflo code is {{ .Token }}`. If "Confirm email" is off, sign-up refuses with a message instead of letting people in unchecked. "Forgot password?" on the log-in page sends the default **Reset Password** email, which carries a link, so that template needs no change. Do add `<your site>/reset-password` (and `http://localhost:5173/reset-password` for local testing) to Authentication, URL configuration, Redirect URLs: the link only comes back to a page that is on that list.
   - **Google, GitHub and Discord sign-in** (the icons on the log-in page): in Authentication, Providers, enable each one and paste the client ID and secret from its developer console. In each console, set the callback URL to the one Supabase shows on that provider's page. In Authentication, URL configuration, add `http://localhost:5173/login` and your deployed `https://<site>/login` to the redirect URLs. Until a provider is enabled, its button returns an error from Supabase and signs nobody in. In demo mode the buttons say they need the online version.
5. Create the test account:
   ```bash
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed
   ```
   This creates `test@taskflow.example` / `TaskFlow-test-1` with a list of open and completed tasks. The service-role key is used only by this local script. Never put it in `.env` with a `VITE_` prefix, in the browser, or in Git.
6. Deploy the assistant function and set its secrets (the model key stays on the server):
   ```bash
   supabase functions deploy ai-assistant
   supabase secrets set GEMINI_API_KEY=... # or ANTHROPIC_API_KEY, or OPENAI_API_KEY: any one is enough, several are tried in turn
   ```
   Deploy the `delete-account` function too, with `supabase functions deploy delete-account`: **Delete account** (Settings, Account settings) calls it, because removing a user needs the service key, which must never reach a browser. Until it is deployed, the button asks for the password and then says the account could not be deleted, and nothing is deleted. In the demo version there is no server: the account and what this browser kept for it are removed at once.
   And, if you want **email reminders** (Settings, Notifications, Email notifications), deploy the function that sends them, give it an email service, and schedule it. Until all three are done the switch refuses to turn on and says email is not set up, so it is never on for something that will not happen:
   ```bash
   supabase functions deploy send-reminders
   supabase secrets set EMAIL_API_KEY=... EMAIL_FROM="Taskflo <reminders@your-domain>" APP_URL=https://your-site.example
   ```
   `EMAIL_FROM` must be an address your email service has verified (the function talks to Resend; set `EMAIL_API_URL` to use another service that takes the same request). Then, in the Supabase dashboard (Integrations, Cron), add a job every minute that sends an HTTP POST to `https://<project>.supabase.co/functions/v1/send-reminders` with the body `{"op":"run"}` and the header `Authorization: Bearer <service role key>`. Keep that key in the dashboard or the Vault, never in Git. Each reminder is claimed before it is sent, so it is emailed once; one that was due more than six hours ago is left alone.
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
4. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_TURNSTILE_SITE_KEY`. Also set `VITE_SUPPORT_EMAIL` on the host (it is public, not a secret; locally it is in `.env.local`): the address the Help panel's "Email support" bar and the landing page's Contact section write to. Without it both are greyed out and say the address is not set up.
5. `public/_redirects` already routes all paths to `index.html` for React Router. Pages serves over HTTPS.
6. In Supabase, Authentication, URL configuration: add the Pages URL as the site URL.

## Sign-up, Terms of Service and the robot check

Creating an account goes through three gates, in this order:

1. **Terms of Service.** The form has a box to tick, with a link to the full text at `/terms` (public, opens in a new tab). "Create account" stays off until it is ticked, and the backend refuses to create an account without it. The agreement (version and time) is stored on the account itself. The text lives in `src/features/legal/termsContent.ts`, adapted from `TaskFlow AI - Terms of Service.pdf` (ReelEase, ATF AI Challenge prototype terms), with the product named Taskflo and its assistant Taskflo AI (ORA) throughout. Section 15 of the Terms is also the only privacy text there is. The Terms last changed on 18 December 2026 (that rename), so `TERMS_VERSION` is `2026-12-18-prototype-3`.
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

The assistant is called **ORA**. Its name and its picture (the name in letters) are fixed: users cannot rename it or change its picture, so they can only be seen, never changed. Settings has one small ORA card that opens **ORA settings** (below); there, under Voice & listening, is **Respond when I say its name**, which lets the floating assistant button react when it is called. It needs no server, so it works in demo mode too. When it hears the name, a gradient outline comes out round the button and stays for as long as it can hear a voice. **It never opens the chat**: that only happens when the button is pressed. It can still answer out loud while the chat stays closed (see *Answering out loud*, below).

- **While someone is talking, the outline waves like sound** (blue, indigo, red and orange, with fainter echoes behind it), taller the louder the voice. When the talking stops (after a pause of under half a second, so a gap between words does not count) it goes back to the plain gradient ring, and **after three seconds without a voice it goes away**. Any voice in that time brings the wave back and starts the three seconds again; saying the name again does the same. Opening the chat, leaving the tab or signing out ends it at once. With reduced motion set in the system, it is a still ring and does not wave, but it comes and goes on the same rules.
- **How it knows there is a voice** (`src/features/ai-assistant/useCallRing.ts`): from the moment the browser confirms it is listening for the name, the page also reads how loud the microphone is, fifty times a second, in the browser. Nothing is recorded, kept or sent. It is read early so that it already knows the room when the name is heard and there is no wait for the microphone to open. The microphone is requested raw by default (no gain control, echo cancelling or noise removal), because those would flatten the difference between a voice and the room that this measures, and on some systems turn down other sound that is playing. Noise reduction and echo cancellation can be switched on in ORA settings, Personalize Voice; both are off until then. It is closed when listening stops (chat open, tab in the background, switch off).
- **Music and other sound in the room:** only the range where speech lives (200 to 3800 Hz) is measured, so bass and hi-hats do not count. The room's level is taken to be how loud it was in the quiet moments of the last four seconds, and a voice has to rise 6 dB above that to count (and may fall to 3.5 dB above it before it stops). So **music that is playing is the room, not a voice**: with music and nobody talking the outline goes away after the same three seconds, and a voice over the music makes it wave. Readings taken while it believes someone is talking are not added to the room, so a long sentence cannot talk itself into the background. A loud sound that does not vary for over a second (a fan, music that has just started) is learned as the room. A noise shorter than 60 ms (a key press) is ignored.
  - **Limits.** It separates a voice from music by how much louder the voice is, not by what it is. In a replay of recorded speech (a Windows text-to-speech voice) over synthetic music it kept the outline waving through 83% of the talking when the voice was 7 dB louder than the music at the microphone and 72 to 74% when it was about as loud (a quiet room gave 87%, the rest being the speech's own pauses), with no false alarms from the music alone, on a steady track and on one with pumping and swells. A voice well under the music's level is not heard this way. Singing in the music counts as a voice. If the speech recogniser still picks words out of the music, those keep the outline out (counted as said half a second before they arrive, so they do not hold it past your voice), but the outline only waves from the microphone reading. Closer to the microphone, or headphones for the music, makes the biggest difference.
  - **If the reading is not available** (the browser refuses the microphone, or the page has not had a click since it loaded and the browser keeps its audio suspended), the recogniser hearing words stands in for it, and the outline waves while words come in.
- **Hearing the name over music** depends on the browser's speech recogniser, which Taskflo does not control. It asks the recogniser for three guesses at each phrase and accepts the name in any of them, and starts a new listening session the moment the browser ends one.

- **Off until the user turns it on**, one device at a time (the choice is kept in that browser). It needs microphone permission. If the browser refuses, the switch goes back off and says why.
- It uses the browser's own speech recognition (Web Speech API), which exists in Chrome and Edge. In those browsers the speech is processed by the browser maker's online service, not by Taskflo. Taskflo never receives or keeps the audio: each piece of speech is compared with the name and dropped, except a request said right after the name (see *Answering out loud*), which is handed on as text. The switch says so.
- **Answering out loud.** Say the name and a request in one go ("Aura, what is on today?") and Taskflo AI (ORA) answers in the voice, at the volume and speed chosen under Voice settings, with the chat left closed. Say only the name and it says "Yes? I'm listening." and waits eight seconds for the request, which then needs no name. The request is handed on as text, like a typed message, and kept in the conversation (which can be deleted); audio is never recorded or sent by Taskflo. A change it is asked for is made at once, and it tells you aloud that you can say “undo” for 30 seconds (undo works by voice too: say the name, then undo). It stops listening while it speaks (and for a moment after), so it never takes its own voice for yours. Limits: the browser must be able to speak; a browser may stay silent until the page has had a click or key press since it loaded; the "Yes?" phrase is English only; and in a noisy room the recogniser may mishear the name or the request.
- It listens only while the Taskflo tab is in view, and pauses while the chat is open (the chat's own dictation needs the microphone).
- A recogniser has no way to know the word ORA, so it writes down whatever it sounds like. "Aura" is exactly how it sounds, and is what you will usually get, so ORA, Aura, Orah, Ohra, Oura and Orra all count (`WAKE_NAMES` in `src/lib/wakeWord.ts`). They must be a whole word on their own: "tea or a coffee" never wakes it. While the switch is on, Settings only ever says "Listening. Say ORA." It never writes out what was said.


### ORA's settings

Settings, ORA settings (`/app/settings/ora`) has five sections: Voice & listening, Personalize Voice, Voice & responses, History, and Privacy & security. The activity log is still kept and can be opened from the chat; the settings have no control for deleting it (it goes when the account is deleted). Every control does something. There are no switches for things that are not built, and no "Not available" labels: what the app lacks is left out, not shown as a dead control.

- **Two places settings live.** Choices about this computer (the microphone switch, "Respond when I say ORA", the voice, speed, volume and sound effects) are kept in that browser. Choices about how ORA behaves (language, sensitivity, what is remembered, and so on) follow the account, in `user_settings.ora_settings` (migration `0004`), and in demo mode in the browser. A change is shown as saved only after storage confirms it; a failed save shows its reason and leaves the control as it was.
- **Permissions are enforced by the server, not by the model.** The model only records what it was asked to change; whether it is made is decided by the server, and nothing is made while ORA is paused. The Edge function reads the settings from the database, never from the request; if they cannot be read it refuses rather than guessing; and two simultaneous requests cannot make the same change twice. The rules live in one shared module, `supabase/functions/_shared/ora.ts`, used by both the page and the function. In demo mode the basic helper applies the same rules in the browser. The server cannot undo a change: that is done by the chat, which marks it `undone` in the log only for a change made less than a minute earlier.
- **History** is not a settings page: it lists the conversations the user has had with ORA, one line each (named by the first thing they said), newest first. Clicking one shows what was said, and each can be deleted, after a question, and below the list a "Clear history" button deletes them all, after a question. A conversation moves into the list when a new chat is started; the latest 30 are kept, each cut to its last 40 messages, in this tab, so they are gone when it is closed. The choices that used to be in Privacy & security (where to keep conversations, ending one after being idle, deleting activity automatically) have no screen any more: the defaults above apply (this tab, never, keep), and the code still honours a different value if an account already has one saved. Three behaviours that used to be switches are built in: speech stops when the user types, dictates or sends; ORA asks one short question when a request is unclear (and never guesses a date or a time); and the model is shown the latest 20 messages. The wait for an answer is a fixed 60 seconds.
- **Speed, pitch and volume** (Voice & responses) are rotary knobs, kept on this device. They turn by dragging, and from the keyboard with the arrow keys, Page Up and Page Down, Home and End.
- **Dictation** is always tidied, with no setting for it: filler sounds ("um", "uh", "er", "hmm"; English only, because in some languages they are real words) are taken out, and capitals, spacing and a closing full stop or question mark are added. It also uses the user's own words and corrections. The microphone test uses the same voice detector, at the same rate and sensitivity, as the outline.
- **Privacy & security** is the privacy statement, in five numbered parts (Data Privacy, Voice Privacy, Permissions, Data Protection, User Control), an introduction, and the closing "Our privacy commitment". It is the owner's text with the product and assistant names changed (Taskflo, Taskflo AI (ORA)), and **every line is something the app does**. The only control on it is downloading the data (part 5); the microphone switch is in Voice & listening and clearing conversations is in History. Lines of the original that describe things the app does not have were not kept as written, so the page never promises them: two-factor sign-in, a list of active sessions and devices, suspicious-login monitoring, a voice history to manage (audio is never recorded, and the page says so), permission levels to review and revoke (every change is asked for one at a time, and the page says so), connected applications to disconnect (there are none, and the page says so), "digital twin" (the assistant never speaks as the user), and encryption of sensitive information (the page says the connection is HTTPS and the AI key stays on the server). `tests/unit/oraSettingsPage.test.tsx` fails if a claim like those comes back. If any of them is built later, add the line then.
- **Not built, and so not shown:** Gemini, ChatGPT and your own key as the model; push to talk; listening in the background; choosing a microphone; voice authentication; parallel execution and automatic retries; automation; advanced voice providers; two-factor sign-in; active sessions and devices.

## How security works

- **RLS on every private table** (`lists`, `tasks`, `schedule_items`, `reminders`, `user_settings`, `ai_actions`): select, insert, update and delete are limited to `user_id = auth.uid()`. The `anon` role has no table access. `feedback` is insert-only for signed-in users (there is no select policy, so it cannot be read through the API).
- **Task ownership is a database constraint.** `tasks (list_id, user_id)` is a composite foreign key to `lists (id, user_id)`, so a task can never point at someone else's list, even through a crafted request. A trigger blocks reassigning `user_id`.
- **Deleting a list cascades to its tasks.** Open-task counts are computed from task rows, never stored.
- **The AI cannot write directly.** The edge function runs with the caller's JWT and the anon key, so every query is filtered by RLS. The model only has read tools and `propose_*` tools (the name is historical: they record the change); the records are rows in `ai_actions`. The chat then asks for the change to be made (op `apply`), and a change is marked `applied` only after the database returns the affected rows. Otherwise it is marked `failed` and the UI says nothing was saved. Undoing is done by the chat through the normal data service (so RLS applies to it too), by comparing the data before and after the change.
- **Secrets:** the model keys live in Supabase function secrets (online) or in `.env.local` on this computer (demo mode), never in the browser. The browser only ever gets the public anon key.
- **Failed saves are never shown as saved.** The UI state changes only after the service confirms the write.

## What works, and what does not (yet)

| Feature | Status |
| --- | --- |
| Register, log in, log out, session across refresh, protected routes | Works |
| Terms of Service before sign-up, 6-digit email code, robot check | Built. Demo mode: works, with an on-screen code and no robot check. Online: needs steps 4 and 7 above, not verified end to end against a real project |
| Forgot password (log-in page only): emailed reset link, then a page to choose a new password | Built. Demo mode: works, with the link shown on screen. Online: needs the redirect URL in step 4, not verified end to end against a real project |
| Calling the twin by name (opt-in, per device) | Built. The outline (waves while a voice is heard, plain ring when it stops, gone after 3 seconds, music playing counts as the room) is covered by unit tests and was measured in a real Edge browser with a stand-in speech recogniser, a text-to-speech voice and synthetic music fed in as the microphone. It has not been tried with a real voice, real music and a real microphone, so how well the thresholds suit your microphone, speakers and room is untested; recognising the name itself over music has not been tested at all. Needs Chrome or Edge and microphone permission |
| ORA settings (voice, recognition, replies, conversation, privacy) | Built and covered by unit tests, including the rules the Edge function enforces (run against a stand-in database and model, not a real one). **The Edge function has not been deployed or run against a real Supabase project**: deploy it with `supabase functions deploy ai-assistant` and apply migration `0004` before relying on it online. How the voice features behave with a real voice, music and microphone is untested |
| Profile settings (Settings): personal information, account settings, notifications | Built and covered by unit tests (against the demo backend). **Personal information** (the header): profile picture, cover, full name, username (unique), email address and phone number (picked from a list of country codes, and saved only after a 6-digit code sent to the account's email address has confirmed it; in demo mode no email is sent, so the code is shown on screen, as at sign-up; online it uses Supabase's email sign-in code, `signInWithOtp` and `verifyOtp`, so the project's "Magic Link" email template must include `{{ .Token }}`, and this path has not been run against a real project; a number saved before country codes existed is kept as it was written). **Account settings**: change password, log out, and delete the account (the password is asked for first; in demo mode it is removed at once, online it needs the `delete-account` function from step 6). **Notifications**: push notifications (browser notifications on this device, while the app is open), task reminders, and email notifications. **Online only, not verified against a real project:** changing the email (it takes effect when the link sent to the new address is opened), email reminders (need the `send-reminders` function, an email service and a schedule, all in step 6; in demo mode the switch is greyed out because there is no server to send from). Light or dark is the switch at the foot of the sidebar, and in the account menu, which also has the time zone (next row) |
| Time zone (account menu, the picture in the top corner, "Timezone" above Log out) | Built and covered by unit tests (the date and clock logic in several zones, and the menu: search, hover, keyboard, saving) and tried in Edge. Resting the pointer on the row opens a list beside the card: "Auto detect" (this device's own zone) first, then every zone the browser knows, west to east, each as "(UTC+05:30) Kolkata". Choosing one is saved with the account (`user_settings.preferences.timeZone`, migration `0005`; empty means Auto) and applies everywhere at once: "today", the calendar and schedule, due times, reminder times, and the greeting. The offline helper reads "today", "tomorrow" and times in that zone too. Online, ORA is sent the zone's name with each message, together with the current time in UTC; how well the model works out "tomorrow at 9" from that has not been tried against a real model. A zone name the browser does not know is ignored and the device's zone is used. Moving forward by days keeps the clock time across a daylight-saving change (09:00 stays 09:00). Stored times are not changed: they are moments in time, shown in the chosen zone. The offsets are worked out when the menu is opened, so they are right for today's date |
| Feedback (the "Feedback" button before the search box) | Built and covered by unit tests. The person writes up to 2000 characters; it is stored in the `feedback` table (migration `0007`) with their user id and the first two parts of the page they were on (never a list or task id). The table is insert-only for signed-in users: nobody can read it back through the app. **Read it in the Supabase dashboard, Table editor, `feedback`.** In demo mode it is kept in the browser only, and the dialog says so. The thank-you shows only after the message is stored; a failure shows the reason and keeps what was typed. The online insert is not verified against a real project |
| Sign in with Google, GitHub or Discord | Built, not verified end to end: needs each provider enabled in Supabase (step 4). Demo mode says it needs the online version |
| Lists (create, rename, delete with confirmation), tasks (create, edit, complete, reopen, delete), accurate open counts | Works |
| Task history (the clock icon at the right of the My Tasks heading) | Built and covered by unit tests. A wide card with every task that was completed or deleted, newest first, without list names (tabs: All, Completed, Deleted); an X at the top right closes it. Tasks have no "cancelled" state and a deleted task is gone, so each task deleted from My Tasks, from a day card in My Schedule (every entry there has a delete icon; a task asks first), or by Taskflo AI (ORA), is written to a list of the last 200 kept **on this device only** (not on the account); a deletion that is undone is taken off it. Tasks that disappear because their whole list was deleted from a list card are not recorded. **Clear history** asks first, then deletes the completed tasks for good and empties that list; unfinished tasks and lists are not touched. |
| Daily briefing | Works. Built from your real tasks and schedule. With no dates or priorities it says there is not enough information instead of inventing a plan |
| Schedule (day and week), appointments, conflict flags | Works |
| Reminders | Works as **browser notifications while the app is open**, with permission granted in Settings. A task can carry its own reminder time ("Remind me", in a task's Edit form and in New Task on the dashboard): it is kept as a reminder linked to the task, shown under the task's date, reworded when the task is renamed, removed with the task, and dropped (not announced) if the task is done by the time it falls due. A time that has already passed is refused |
| Productivity | Works. Based on completed and open tasks |
| AI chat, natural-language task creation and editing, daily and weekly plans | **Demo mode with a Gemini key: verified live** (chat, reading tasks and the schedule, proposing tasks, reminders and plans, refusing to book) through `npm run dev`. The Anthropic and OpenAI paths are covered by tests against stand-ins for their servers only: no working key for either has been tried. **Online** it needs the Supabase function and a key (step 6), and has not been deployed or run against a real project |
| Phone push reminders when the app is closed | Not built: push notifications are browser notifications while the app is open |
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
  functions/    ai-assistant, verify-human, delete-account and send-reminders edge functions (_shared/brain.ts: the model providers, tools and rules; _shared/ora.ts: ORA's settings)
server/         the dev-server endpoint that lets demo mode use a model (keys stay server-side)
tests/          unit/ and e2e/
```

## Submission checklist

- Production URL: _add after deploying to Cloudflare Pages_
- GitHub repository: _add after pushing_
- Test account: see above (create with `npm run seed`)
