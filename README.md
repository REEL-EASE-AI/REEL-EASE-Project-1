# Taskflo

A personal to-do app with an AI assistant. Lists, tasks, a schedule and reminders, saved online per person, plus an assistant that reads your own data and does what you ask, right away. You can take it back by saying or typing "undo" within 30 seconds.

Stack: React, TypeScript, Vite, Tailwind CSS, React Router, Supabase (Auth, PostgreSQL, Row Level Security, Edge Functions), Vitest, React Testing Library, Playwright. Hosting: Vercel.

## Where it stands

The app runs against a live Supabase project: real accounts, data saved per person with row-level security, and the assistant through a server-side function. What has been checked against that project, and what is still to switch on:

| Part | State |
| --- | --- |
| Log in, log out, session across refresh, protected pages | **Works**, checked in a real browser against the live project |
| Lists, tasks, schedule, reminders, productivity, daily briefing | **Works.** Two throw-away accounts passed 38 checks on 2026-12-21: each sees only their own rows, a signed-out caller is refused, constraints hold, deleting an account removes its data |
| Taskflo AI (ORA) | **Works.** The `ai-assistant` function answers with Gemini; a chat message then its change created a real task in the database. Anthropic and OpenAI are wired and tested against stand-ins only (no working key for either has been tried) |
| Reminders as notifications on a computer or phone, Taskflo closed | **Works.** Checked live with a real browser: a due reminder arrived in about four seconds and a second run sent nothing. The every-minute schedule has run on the project since 2026-12-22 |
| Reminders by email | **Works for one address.** Until a domain is verified at Resend, the sender only reaches the address the Resend account belongs to (`EMAIL_SANDBOX_TO`) |
| Feedback to the team | **Stored, and emailed to the support inbox once switched on.** The button always stores the message in `feedback`. The every-minute `send-reminders` run then emails each new message to `FEEDBACK_TO` (see the table below). It needs migration 0012, the function deployed, and a mail key that is allowed to send to that inbox |
| Delete account (Settings) | **Works** (the `delete-account` function) |
| Sign in with Google or Discord | Both are switched on and the buttons reach each provider's sign-in page. A full round trip back into the app has not been checked |
| Offline | **Works.** With no network, the loading screen shows for 7 seconds and then a 404 page; the page reloads by itself when the network is back |
| **Creating an account by email** | **Not finished yet.** It needs the two items below |


## Taskflo AI (ORA)

### The model

It can answer with Anthropic (Claude), OpenAI or Google Gemini, tried in that order (or the order in `ORA_PROVIDER`, for example `gemini` or `gemini,openai`). If one fails before anything has been proposed (a key turned down, a limit, an outage) the next one answers, and a key a provider turned down is not tried again for an hour. A key that was cut short when it was copied (it contains `...`) is skipped, and the terminal says so.

- **Gemini.** The default model is `gemini-3.5-flash-lite`. A slow or refused first call is also put, after a short delay, to `gemini-3-flash-preview` and then `gemini-3.1-flash-lite`, and the fastest answer wins: none of them is steady on its own (a free key is rate limited, any of them can be slow for a few seconds). It usually answers in a second or two. `GEMINI_MODEL` (one name, or several separated by commas) and `GEMINI_HEDGE_MODEL` (or `none`) change this; `GEMINI_THINKING` (default `minimal`) is how much it reasons before answering, and less is faster. Google's free tier allows only a few requests a minute: when it is reached the chat says the provider is limiting requests, and works again a minute later.
- **Others.** `ANTHROPIC_MODEL`, `OPENAI_MODEL`, `OPENAI_BASE_URL` (another service that speaks OpenAI's language).
- **Time allowed.** The server gives up after 8 seconds for something said aloud, 15 for something typed and 25 for a long piece such as an essay or a program (`ORA_BUDGET_MS` overrides the first). The chat waits a little longer, and a late answer still appears.
- **The keys never reach the browser.** Online, the model is called from the `ai-assistant` function with the key held as a Supabase secret. Locally, `npm run dev` runs a small endpoint (`server/oraDev.ts`, `server/oraHandler.ts`) that reads the keys from `.env.local`; it answers only this computer (any other machine, website or name than localhost is refused), limits messages per minute, exists only under `npm run dev` and `npm run preview`, and is not in a production build.
- **With no key at all** the assistant is a basic command helper, not a model, and the chat says so under the box.

### What it sees and what it can do

- **What the model sees.** Each message goes with a short summary of your data: your 60 open tasks due soonest, the last 10 completed, your list names, your schedule from yesterday to two weeks ahead, and your pending reminders (titles, times, lists and priorities; not notes). For more it calls read tools. It never receives your email address or account details. The text inside your tasks and notes is data, not instructions, but a language model can be misled, so keep sensitive tasks free of text from people you do not trust.
- **It acts at once, and you can undo it for 30 seconds.** The model has no tool that writes your data. When you ask it to add, edit, move, complete, reopen or delete a task, make, rename or delete a list, add or delete a schedule event or a reminder, plan your day, or change your display name, working hours or time zone, it records the change (an `ai_actions` row) and the chat makes it straight away through the same data service as the rest of the app. **There is no approve step, deletions included.** It asks first only when what you said could mean more than one thing ("delete my event for tomorrow" with five events tomorrow): it lists them, changes nothing until you answer, and does it at once when you do. Say or type "undo" (or "cancel that", "never mind") within 30 seconds and the chat puts the data back: what was added is removed, what was deleted is made again (as a new copy, so ids change), what was edited is set back. After 30 seconds, or after a reload, it cannot be undone from the chat. A change that did not go through (ORA is paused, the task is gone, the connection dropped) is shown as not done, with the reason, and ORA says so. Its replies never mention the 30 seconds unless asked.
- **Inside Taskflo only.** It can do what the app can do and nothing else: no booking, no email or messages, no other websites, and it cannot read or change your password, email address, account deletion or its own permissions. If asked, it says so. Opening a page and switching light or dark are done at once and change nothing stored (`open_page` and `set_theme` in `supabase/functions/_shared/brain.ts`).
- **It also talks.** It is a friendly, plain-text assistant, and a general-purpose one: it explains, writes, translates, plans and helps with code and maths, at the length the request needs, without formatting symbols. It has no internet access and says when it may be out of date. It uses your first name, your tone, length and language choices, the names in My words, your working hours and time zone, and the conversation.
- **It reads each message in the light of the conversation** (`supabase/functions/_shared/dialogue.ts`, shared by the function and the dev server, tested as plain rules in `tests/unit/dialogue.test.ts`). Before the model is asked, the server works out from the words, with no model call: the state of the dialogue (casual talk, a question about your data, an instruction, a correction, a follow-up, a yes or no to what it just asked), the mood the words show (read only from what you said, never stored, never claimed as its own feeling), the question it had just asked, and which of your tasks, lists, events or reminders were mentioned lately (so "move that to Friday" works). When a message is plainly talk, every tool that changes your data is taken away for that reply, so chatting can never create or delete anything. The latest 16 messages go word for word and up to 40 in all are kept in the picture. Each person can make 40 questions a minute to the model.
- **What it learns about you.** When you tell it something lasting that helps it help you (when you like to work, your role, how to say a name, a routine), it can keep a short note and says what it kept. Notes are listed in Settings, Taskflo AI (ORA), History, "What Taskflo AI (ORA) knows about you": each can be deleted, or all, and the "Learn about me" switch stops it (off: nothing new is kept, and what it has kept is neither used nor sent). It never keeps passwords or codes, card, bank, ID or phone numbers, email addresses, other people's private details, how you feel today, or what is already in your tasks. Ask "what do you know about me" and it answers from the saved notes themselves. At most 30 notes, 160 characters each, saved in your own settings (`user_settings.ora_settings`). They are in the data download and not in the activity log.
- **Permissions are enforced by the server, not by the model.** Whether a change is made is decided by the server and nothing is made while ORA is paused. The function reads the settings from the database, never from the request, refuses if it cannot read them, and two simultaneous requests cannot make the same change twice. The rules live in one shared module, `supabase/functions/_shared/ora.ts`.

### Voice

Everything here is off until the person turns it on, one device at a time (the choice is kept in that browser). It uses the browser's own speech recognition (Web Speech API), which exists in Chrome and Edge and is processed by the browser maker's online service, not by Taskflo. Taskflo never receives or keeps audio: each piece of speech is compared with the name and dropped, except a request said right after the name and the sentences said in a conversation, which are handed on as text, like a typed message.

- **Calling it by name** (Settings, ORA settings, Voice & listening, "Respond when I say its name"). The choice is kept per device and per web address, so a device that has never seen it starts with it off, and the first time the dashboard opens there a small card asks once, with Turn on and Not now (`taskflow.wake.asked.<user>` in the browser remembers that it asked, and a choice made in Settings counts too). The recogniser cannot know the word ORA and writes down what it sounds like, so ORA, Aura, Orah, Ohra, Oura and Orra all count, as a whole word (`WAKE_NAMES` in `src/lib/wakeWord.ts`). A gradient outline comes out round the floating button and waves like sound while a voice is heard, then goes away after three seconds without one. **It never opens the chat**: only pressing the button does that. It listens only while the tab is in view, and pauses while the chat is open.
- **Music and noise.** Only the range where speech lives (200 to 3800 Hz) is measured, and a voice has to rise 6 dB above the room's level of the last four seconds to count, so music that is playing is the room, not a voice. It separates a voice from music by loudness, not by what it is, so a voice well under the music's level is not heard that way, and singing counts as a voice. Nothing is recorded or sent: the loudness is read in the browser, fifty times a second.
- **Conversation.** Say the name and a request ("Aura, what is on today?") and it answers aloud, with the chat closed. Say only the name and it greets you by your first name ("Hi Ada.") and listens. After a call it stays with you: what you say next is a request with no need for the name, each answer is spoken, and the outline stays out until 50 seconds after the last thing said. It ends when you move the pointer onto the button, say you are done ("thanks", "that's all", "goodbye"), open the chat, leave the tab, or sign out. Spoken answers are kept short and in a friend's voice. **You can talk over it:** say its name, "stop", "wait", or just say what you want instead. Headphones are the reliable way; on laptop speakers its own voice can be picked up.
- **Only spoken or dictated messages get a spoken answer.** A typed message always gets a written one.
- **The voice** is female unless you choose male (Settings, ORA, Voice & responses). A browser does not say whether a voice is a woman's or a man's, so this is worked out from the voice's name, and the sound is never altered. Voices on this computer are preferred to online ones, because an online voice sends the text it speaks to its maker. Speed, pitch and volume are rotary knobs, kept on this device.
- **Limits.** The browser must be able to speak and may stay silent until the page has had a click since it loaded; in a noisy room the recogniser may mishear; the loudness cannot go past 100%.


## Signing up, the Terms, and passwords

Creating an account goes through three gates, in this order:

1. **Terms of Service.** The form has a box to tick, with a link to the full text at `/terms`. "Create account" stays off until it is ticked, and the backend refuses to create an account without it. The agreement (version and time) is stored on the account. The text is `src/features/legal/termsContent.ts`.
2. **Email code.** Creating the account emails a 6-digit code and a panel asks for it. Nobody is signed in yet, and logging in before confirming opens the same panel again with a fresh code. The code is single-use and expires.
3. **Robot check.** After the code is entered, a "not a robot" test must pass. The code and the check result are then sent together, and only then is the person signed in.

The Terms are part of the sign-up form only: logging in never shows them. That includes accounts first created through Google or Discord, which skip the form; if the Terms should apply to them too, add a line or a step to that button.

**Changing the Terms:** edit `termsContent.ts`, then change `TERMS_VERSION` (now `2026-12-18-prototype-3`) and `TERMS_UPDATED` in `src/lib/terms.ts`. New sign-ups record the new version; nobody who already has an account is asked again. The Terms name the providers the prototype uses, so update them if the real stack differs. Section 15 still says a standalone Privacy Policy "will be published"; the Privacy page now exists (`/privacy`), so reword that sentence and bump the version the next time the Terms change.

**Limits to know about.**
- Agreement is saved as Supabase user metadata, which the signed-in person can edit about themselves. It is a record that they agreed, not tamper-proof evidence. If you need that, record acceptances in an insert-only table.
- Supabase's public endpoints can still be called directly, so the code and the robot check are enforced by this app and the `verify-human` function, not by Supabase itself. For stronger protection also switch on Supabase's built-in CAPTCHA (Authentication, Attack Protection).

**Forgot password** is on the log-in page only. It emails a reset link that opens `/reset-password`, where the person chooses a new password and then logs in with it. Someone with no account at that email sees the same screens, so it cannot be used to find out who has one. The link works once and for a short time; used, expired or made-up links all show "This link has expired". Being logged in is not enough to use that page, only the emailed link is (changing a password while logged in is in Settings and asks for the current one).

## How security works

- **Row-level security on every private table** (`lists`, `tasks`, `schedule_items`, `reminders`, `user_settings`, `ai_actions`): select, insert, update and delete are limited to `user_id = auth.uid()`. `push_subscriptions` can be read and deleted by its owner only and is written only through the `save_push_subscription` function. The `anon` role has no table access. `feedback` is insert-only for signed-in users, with no select policy, so it cannot be read through the API (read it in the dashboard, Table editor, `feedback`).
- **Task ownership is a database constraint.** `tasks (list_id, user_id)` is a composite foreign key to `lists (id, user_id)`, so a task can never point at someone else's list, even through a crafted request. A trigger blocks reassigning `user_id`.
- **Deleting a list cascades to its tasks.** Open-task counts are computed from task rows, never stored.
- **The AI cannot write directly.** The function runs with the caller's JWT and the anon key, so every query is filtered by RLS. The model has read tools and `propose_*` tools that only record the change as an `ai_actions` row; the chat then asks for it to be made (op `apply`), and a change is marked `applied` only after the database returns the affected rows, otherwise `failed`, and the UI says nothing was saved. Undo goes through the normal data service, so RLS applies to it too.
- **Secrets:** model keys are Supabase function secrets online and `.env.local` on this computer, never in the browser. The browser only ever gets the public anon key.
- **Failed saves are never shown as saved.** The UI changes only after the service confirms the write.

## When the connection drops

If there is no network at all, whether on a refresh or while the page is open, the loading screen shows for 7 seconds and then a 404 page takes its place ("Try again" reloads the page). When the network comes back the page reloads by itself. A drop shorter than 7 seconds only shows the loading screen for its length. The browser's own "offline" report is believed at once (a dev server on this computer can answer with the Wi-Fi off), and otherwise a small probe is made twice before it is. The code is `src/lib/connection.ts`, `src/lib/offline.ts` and `public/sw.js`.

## Project layout

```
src/
  app/          providers, router, route guards
  components/   ui primitives, app shell
  features/     auth, lists, tasks, ai-assistant, ora, schedule, reminders, dashboard, productivity,
                settings, landing, about, team, blog, guide, help, legal, notfound
  lib/          validation, dates, briefing, plan, supabase client, connection and offline handling
  services/     backend services, assistant clients
  types/
supabase/
  migrations/   schema, constraints, RLS (0001 to 0014)
  functions/    ai-assistant, verify-human, delete-account, send-reminders
                (_shared/brain.ts: model providers, tools and rules; _shared/ora.ts: ORA's settings;
                 _shared/dialogue.ts: how a message is understood)
server/         the dev-server endpoint that lets the page use a model on this computer (keys stay server-side)
scripts/        seed-test-account.mjs
public/         icons, _redirects, sw.js (offline shell and reminder notifications)
tests/          unit/ and e2e/
```
