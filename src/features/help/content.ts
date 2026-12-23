/**
 * What the Help panel says. Everything here describes how Taskflo really behaves, and the places it points to are real settings
 * pages (a test checks that each one exists). Nothing promises a support desk, a status page or a community: there is none yet.
 */
export interface Issue {
  id: string
  question: string
  answer: string[]
  /** A page that fixes it. */
  link?: { label: string; to: string }
  /** Only for the demo (this browser) or the online version, when the answer differs. */
  only?: 'demo' | 'online'
}

export interface Topic { id: string; title: string; blurb: string; issues: Issue[] }

const SETTINGS = '/app/settings/ora'

export const TOPICS: Topic[] = [
  {
    id: 'signin',
    title: 'Signing in',
    blurb: 'Codes, passwords and sign-in problems.',
    issues: [
      {
        id: 'no-code', question: 'I did not get my 6-digit code',
        answer: ['Check your spam folder first. Then, in the confirmation box, press Send a new code (it is available a minute after the last one) and use the newest code.'],
      },
      {
        id: 'bad-code', question: 'My code is wrong or has expired',
        answer: ['A code works once and only for a short time. Ask for a new one in the same box. If you closed the box, log in with your email and password: it opens again with a fresh code.'],
      },
      {
        id: 'create-grey', question: 'The Create account button is grey',
        answer: ['It stays grey until you agree to the Terms of Service. The password needs at least 8 characters, and the email has to be a real address.'],
      },
      {
        id: 'robot-check', question: 'The robot check does not load',
        answer: ['Check your connection and try again. A content or script blocker can stop it from loading, so try with the blocker switched off for this site.'],
      },
      {
        id: 'forgot', question: 'I forgot my password',
        answer: ['On the log-in page choose Forgot password and enter your email. Open the link we send: it works once, and only for a short time. If it says “This link has expired”, ask for a new one.'],
      },
      {
        id: 'social', question: 'Google or Discord sign-in did not work',
        answer: ['Try again, or log in with your email and password. If the provider’s own page shows an error, the error comes from the provider.'],
      },
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks and schedule',
    blurb: 'When something does not save, or goes missing.',
    issues: [
      {
        id: 'not-saved', question: 'A change did not save',
        answer: ['Taskflo shows a change as saved only after it has really been stored. When a save fails you get a message with the reason, and the control goes back to how it was. Check your connection, then try again.'],
      },
      {
        id: 'find', question: 'I cannot find a task',
        answer: ['Use the search box at the top (press the / key). It searches your task names and your list names.'],
      },
      {
        id: 'deleted-list', question: 'My tasks vanished after I deleted a list',
        answer: ['Deleting a list also deletes every task in it, and that cannot be undone. Deleting a single task only removes that task.'],
      },
      {
        id: 'missing-demo', question: 'My tasks are missing on another device, or after clearing my browser', only: 'demo',
        answer: ['This copy of Taskflo is running in demo mode, so your tasks are kept only in this browser. They are not on other devices, and clearing the site’s data in the browser deletes them.'],
      },
      {
        id: 'missing-online', question: 'My tasks are missing on another device', only: 'online',
        answer: ['Your tasks are saved to your account, so log in with the same email on the other device. If they still do not appear, reload the page.'],
      },
    ],
  },
  {
    id: 'ora',
    title: 'Asking Taskflo AI (ORA)',
    blurb: 'When it does not answer, or a change is not saved.',
    issues: [
      {
        id: 'no-answer', question: 'Taskflo AI (ORA) does not answer',
        answer: ['Taskflo AI (ORA) waits about half a minute for something you typed (10 seconds for something you said aloud) and then tells you it has not answered. If the answer arrives late it still appears in the chat. Check your connection, then ask again.'],
      },
      {
        id: 'not-made', question: 'It says a change did not go through',
        answer: ['The card in the chat says why, and nothing was changed. Common reasons are that Taskflo AI (ORA) is paused, that the task or list was already deleted, or that the connection dropped. Sort that out, then ask again.'],
      },
      {
        id: 'wrong', question: 'Taskflo AI (ORA) got my request wrong',
        answer: ['Say or type “undo” within 30 seconds of the change and it puts things back as they were. After 30 seconds it cannot be undone from the chat, so change it back yourself on the page or ask Taskflo AI (ORA) to fix it. Then ask again with more detail: it does not guess a date or a time, so say them in your request.'],
      },
      {
        id: 'old-chats', question: 'Where are my earlier chats?',
        answer: ['They are listed by title in History. Open one to read it, or delete it there, or clear them all. By default they are kept until you close the tab.'],
        link: { label: 'Open History', to: `${SETTINGS}/conversation` },
      },
      {
        id: 'learns', question: 'What does Taskflo AI (ORA) know about me?',
        answer: ['Only short notes about things you told it about yourself. It is meant to say what it kept, and every note is listed in History, where you can delete any of them or switch learning off.'],
        link: { label: 'Open History', to: `${SETTINGS}/conversation` },
      },
      {
        id: 'basic', question: 'Taskflo AI (ORA) only understands a few things', only: 'demo',
        answer: ['In demo mode Taskflo AI (ORA) is a basic helper on this device. It answers “What do I have today?”, “Which tasks are overdue?” and “What should I work on first?”, and drafts tasks from sentences like “Remind me to call Sandra on Friday”.'],
      },
    ],
  },
  {
    id: 'voice',
    title: 'Voice and microphone',
    blurb: 'When it cannot hear you, or you cannot hear it.',
    issues: [
      {
        id: 'name', question: 'Taskflo AI (ORA) does not respond when I say its name',
        answer: ['Respond when I say ORA is off until you turn it on. The first time you open the dashboard on a device, Taskflo asks once whether to turn it on; if you chose Not now, turn it on under Voice & listening. It listens only while Taskflo is open in your browser, and it needs a browser with speech recognition, such as Chrome or Edge.', 'Say its name and what you want in one go, or say the name alone and it greets you by your first name. Then it stays with you: keep talking, and it answers out loud, at the volume set under Voice settings, if your browser can speak. You can talk over it: say stop, or say what you want instead. Say thanks, or move the pointer onto its button, to end it; it ends by itself after 50 seconds of quiet.'],
        link: { label: 'Open Voice & listening', to: `${SETTINGS}/voice` },
      },
      {
        id: 'blocked', question: 'The browser blocked the microphone',
        answer: ['Click the lock or tune icon beside the address, allow the microphone for this site, then reload the page.'],
      },
      {
        id: 'mic-off', question: 'It says the microphone is switched off',
        answer: ['Microphone on this device is a switch in Voice & listening. While it is off, Taskflo AI (ORA) never touches the microphone on this computer, for its name, for dictation or for a test.'],
        link: { label: 'Open Voice & listening', to: `${SETTINGS}/voice` },
      },
      {
        id: 'no-sound', question: 'The microphone test shows no sound',
        answer: ['In Voice & listening, press Test microphone and speak. If the bar does not move, check that your computer is using the right microphone and that no other program is using it.'],
        link: { label: 'Open Voice & listening', to: `${SETTINGS}/voice` },
      },
      {
        id: 'spelling', question: 'It writes a name or a word wrongly',
        answer: ['Add the name under My words, or add a correction for the word it keeps getting wrong. Both are in Personalize Voice.'],
        link: { label: 'Open Personalize Voice', to: `${SETTINGS}/recognition` },
      },
      {
        id: 'silent', question: 'I cannot hear the replies from Taskflo AI (ORA)',
        answer: ['A message you type is always answered in text only. For what you dictate or say, Read replies aloud is off until you turn it on. Then check Voice volume, and that your browser lists a voice to speak with. Both are in Voice & responses.'],
        link: { label: 'Open Voice & responses', to: `${SETTINGS}/responses` },
      },
    ],
  },
]
