import { AlarmClock, CalendarDays, ChartNoAxesColumn, Clock, ListChecks, Mic, Undo2 } from '../../components/ui/PixelIcons'
import type { LucideIcon } from 'lucide-react'

/** A paragraph, a heading, or a bulleted list. */
export type Block = string | { h: string } | { list: string[] }

export interface Post {
  slug: string
  title: string
  /** One or two sentences, shown on the cards. */
  excerpt: string
  category: string
  Icon: LucideIcon
  /** The day it went up, as YYYY-MM-DD. */
  date: string
  minutes: number
  body: Block[]
}

/**
 * The articles, newest first. The first one is the large card at the top of the blog. Each is about something Taskflo really does, or about
 * a habit that does not depend on it: nothing here promises a feature that is not in the app. To add one, put it at the top of this list (they run newest first).
 */
export const POSTS: Post[] = [
  {
    slug: 'plan-your-day-in-five-minutes',
    title: 'Plan your day in five minutes',
    excerpt: 'A short routine that turns a long list into a day you can actually finish.',
    category: 'Planning',
    Icon: CalendarDays,
    date: '2026-12-19',
    minutes: 4,
    body: [
      'Most days go wrong before they start. The list is long, nothing has a time, and the first hour goes on deciding where to begin. A five-minute plan fixes that, and you can do it with a pen or in Taskflo.',
      { h: '1. Empty your head' },
      'Write down everything that is on your mind, in any order. Do not sort yet. A task you are trying to remember takes up room that a task you have written down does not.',
      { h: '2. Pick the three that matter' },
      'Look at the list and choose the three things that would make today a good day if nothing else happened. Everything else is a bonus.',
      { h: '3. Give each one a time' },
      'A task with a time is far more likely to happen than a task with a hope. Put your three into the calendar as blocks. Things that cannot move, such as an appointment, go in first, and the blocks go around them.',
      { h: '4. Check it against the clock' },
      'Add up the blocks. If they take more hours than you have, something has to move to tomorrow. Do it now, while it is still a choice, and not at six in the evening, when it feels like failing.',
      { h: '5. Leave room' },
      'Plans break on the unexpected, so keep a gap between blocks and one free hour in the day. A plan with no slack is a wish.',
      { h: 'Doing it in Taskflo' },
      'Write the list in My Tasks, put the blocks in My Schedule, and set a reminder for the ones that cannot slip. Or ask Taskflo AI (ORA) to do the planning step: “Plan my day around the dentist at 1.” It works from the tasks and times you already have, and tells you what it changed. If the plan is not right, say “undo” within 30 seconds and it puts everything back.',
    ],
  },
  {
    slug: 'say-it-dont-type-it',
    title: 'Say it, don’t type it',
    excerpt: 'Use Taskflo AI (ORA) by voice when your hands are busy, and choose whether to send at once or read it first.',
    category: 'Taskflo AI',
    Icon: Mic,
    date: '2026-12-17',
    minutes: 3,
    body: [
      'Some tasks come to mind when you cannot type: on a walk, with a bag in each hand, halfway through cooking. Taskflo AI (ORA) takes dictation in the chat, so you can say it and let it do the typing.',
      { h: 'Dictate in the chat' },
      'Open the chat and start the microphone. When you have finished talking there are two ways to end it:',
      { list: [
        'Send turns what you said into text and sends it at once.',
        'Stop turns it into text and puts it in the box, so you can read it, fix a word and send it yourself.',
      ] },
      'Use Send for simple requests, like “Remind me to call Sandra on Friday at 3.” Use Stop when there are names or numbers you want to check.',
      { h: 'Call it by name' },
      'If you turn on calling it by name, in the settings for Taskflo AI (ORA), you can say “ORA” and ask without touching the screen. It is off until you turn it on, and audio is never recorded.',
      { h: 'Say it in one go' },
      'Plain sentences work best, with the what and the when together: “Add buy milk and call the garage to Home and errands.” If a request could mean two things, Taskflo AI (ORA) asks which you meant before it changes anything.',
      'And if it heard you wrong, send “undo” within 30 seconds.',
    ],
  },
  {
    slug: 'act-first-undo-after',
    title: 'Why Taskflo AI (ORA) acts first, and lets you undo',
    excerpt: 'No approve button and no “are you sure?”. A change is made as soon as you ask, and you have 30 seconds to take it back.',
    category: 'Taskflo AI',
    Icon: Undo2,
    date: '2026-12-15',
    minutes: 3,
    body: [
      'Many assistants stop to ask permission: “Shall I add these three tasks?” It sounds careful, but it turns a one-line request into a conversation. Taskflo AI (ORA) works the other way round.',
      { h: 'It makes the change, then tells you' },
      'When you ask it to add tasks, set a reminder or plan your day, it makes the change at once and says what it did, for example “Add 2 tasks to Home and errands.” A deletion is included.',
      { h: 'You have 30 seconds to take it back' },
      'Say “undo” within 30 seconds and everything it just did is put back. After that the change stands, and you can edit it yourself like anything else in Taskflo. It cannot be undone from the chat once the 30 seconds are up.',
      { h: 'Why we chose this' },
      { list: [
        'A question you have to answer every time is a cost you pay every time, and most requests are right the first time.',
        'Taking back a mistake costs one word. Approving every change costs a click on every change.',
        'You can see the result in your own lists, which is a better check than a sentence asking for permission.',
      ] },
      { h: 'When it asks first' },
      'It does stop to ask when a request could mean two things, for example when two of your lists have similar names. Guessing there would be worse than asking.',
      { h: 'What it will not do' },
      'It works from your own tasks and dates, and it never invents a deadline. If you did not give a date, the task has none.',
    ],
  },
  {
    slug: 'one-list-or-many',
    title: 'One list or many? A simple way to sort your tasks',
    excerpt: 'A single list gets long and a dozen lists get ignored. Here is a middle way that is easy to keep up.',
    category: 'Lists',
    Icon: ListChecks,
    date: '2026-12-12',
    minutes: 4,
    body: [
      'Every list system runs into the same problem. Put everything on one list and it grows until you stop reading it. Make a list for every little thing and you spend your time filing. The answer is somewhere in between.',
      { h: 'Start with where a task happens, or who it is for' },
      'Group tasks by place or person, not by how important they feel: Home and errands, Work, Money, a trip you are planning with someone. Those groups stay true from one week to the next.',
      { h: 'Keep it to a handful' },
      'As a rule of thumb, three to six lists is plenty. If a list never has more than a couple of tasks, it probably belongs inside another one. If one has grown past thirty, it is probably two lists.',
      { h: 'Let dates do the sorting' },
      'Importance changes by the hour, so do not build lists around it. Give a task a due date when it really has one, and a priority when it really matters, and let the view do the sorting.',
      { h: 'Review once a week' },
      'Pick a time, ten minutes is enough: close what is done, move what is stale, and delete what you no longer mean to do. Deleting is part of planning. The Productivity page in Taskflo shows how your week went, which makes a good place to start.',
    ],
  },
  {
    slug: 'a-reminder-you-will-not-ignore',
    title: 'A reminder you will not ignore',
    excerpt: 'A due date says when something is due. A reminder says when to think about it. Use each for what it is good at.',
    category: 'Reminders',
    Icon: AlarmClock,
    date: '2026-12-10',
    minutes: 3,
    body: [
      'A task with a due date still depends on you opening the list at the right moment. A reminder does not: it arrives in your notifications at the time you give it, whether or not you are looking at Taskflo.',
      { h: 'Use a reminder for the things that cannot slip' },
      'Not everything needs one. If every task nags you, you learn to ignore all of them. Keep reminders for the few things that go wrong if you forget: a call at a set time, a deadline with someone waiting, a bill with a last day.',
      { h: 'Put the action in the title' },
      'When it goes off you will read two or three words, so make them an instruction: “Call Sandra”, not “Sandra”. You should know what to do without opening anything.',
      { h: 'Give it a time you will be free' },
      'A reminder at nine in the morning for something you can only do at lunch is just noise. Pick a time when you can act on it, a little before the thing is needed rather than at the last minute.',
      { h: 'Setting one' },
      'Add the reminder in Taskflo, with the time you want, or ask Taskflo AI (ORA): “Remind me to call Sandra on Friday at 3.” It makes the reminder as soon as you ask and says what it set. If it picked the wrong day, say “undo” within 30 seconds.',
      { h: 'Clear them as you go' },
      'A new reminder shows a blue dot until you have seen it. Read it, deal with it, and let the dot go: a notification list with a few things in it is one you will keep looking at.',
    ],
  },
  {
    slug: 'time-blocks-and-appointments',
    title: 'Time blocks and appointments: what goes on the calendar',
    excerpt: 'Some things are fixed and some are only intended. Putting them on the calendar in the right order makes a week that holds.',
    category: 'Schedule',
    Icon: Clock,
    date: '2026-12-08',
    minutes: 4,
    body: [
      'A calendar full of appointments is not a plan, and neither is a list of tasks with no times. The My Schedule page is a week calendar that holds both, time blocks and events, so you can see what is fixed and what you have set aside time for.',
      { h: 'Two kinds of entry' },
      { list: [
        'An appointment is fixed by someone else: the dentist, a meeting, a train. It happens at that time whether or not you are ready.',
        'A time block is fixed by you: two hours for the launch page, thirty minutes for the invoices. It only happens if you protect it.',
      ] },
      { h: 'Fixed things first' },
      'Start with the appointments, because they cannot move. Then place your time blocks around them, in the hours when you do your best work. Doing it in this order stops you booking a block on top of something that was always going to win.',
      { h: 'Give a block one job' },
      'A block called “Admin” turns into forty minutes of nothing in particular. A block called “Send the invoice to Marlow Studio” ends when the invoice is sent. Name it after the thing you will have finished.',
      { h: 'Look at the whole week' },
      'The week view shows where the empty space really is. If Wednesday is solid and Friday is bare, move a block before the week begins, not when Wednesday is already over.',
      { h: 'Let Taskflo AI (ORA) place them' },
      'You can also say what you want and let Taskflo AI (ORA) build the day: “Plan my day around the dentist at 1.” It puts time blocks around the appointment it can see, and if the plan is wrong, “undo” within 30 seconds puts everything back.',
    ],
  },
  {
    slug: 'read-your-week-from-what-you-finished',
    title: 'Read your week from what you finished',
    excerpt: 'The Productivity page counts the tasks you completed, not the ones you meant to. Here is how to use it without turning it into a score.',
    category: 'Productivity',
    Icon: ChartNoAxesColumn,
    date: '2026-12-05',
    minutes: 3,
    body: [
      'It is easy to feel that a week went badly or well and be wrong either way. The Productivity page in Taskflo gives you something to check that feeling against: a line for the tasks you added, one for those you completed and one for those you deleted, day by day over the last week, two weeks or month.',
      { h: 'It counts what you did' },
      'Only tasks you ticked off are counted. A task you added, planned and moved three times does not count as completed until it is done, so the completed line shows what you finished, not how busy the list looked.',
      { h: 'Look for the shape, not the number' },
      'One day is a day. A week is a pattern. Which day is the peak of your completed line, and which is the lowest? The answer can be a surprise.',
      { h: 'Use the best day on purpose' },
      'If Thursday is regularly your strongest day, put the work that needs the most attention there, and leave the small jobs for the days that run short. A plan that fits your pattern asks for less willpower.',
      { h: 'Do not make it a score' },
      'A low point on the line is information, not a verdict. A day with a long appointment and one finished task can be a good day. Use the page to ask “what got in the way?”, and change the plan, not yourself.',
      { h: 'A weekly habit' },
      'Open it once at the end of the week, with the list beside it. Close what is done, move what is stale and set up the next week. It takes ten minutes and it is the cheapest way to start Monday with a plan.',
    ],
  },
]

/** “19 December 2026”. The date is read as a calendar day, so it does not move with the visitor's time zone. */
export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))
}
