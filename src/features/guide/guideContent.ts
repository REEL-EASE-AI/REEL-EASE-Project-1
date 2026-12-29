import type { DocumentContent } from '../legal/DocumentPage'

/**
 * The User guide. It names the buttons and pages the way the app does, and it says only what the app does (a test checks the names
 * of the pages it points to). The assistant is written “Taskflo AI (ORA)”, except for the name of the setting “Respond when I say ORA”.
 */
export const GUIDE: DocumentContent = {
  title: 'User guide',
  updated: '29 December 2026',
  subject: 'Taskflo question',
  intro:
    'Taskflo is a notebook for your lists, tasks and schedule, with an assistant, Taskflo AI (ORA), that can do the typing for you. This guide goes through each part in the order you will meet it.',
  sections: [
    {
      title: '1. Getting started',
      blocks: [
        {
          list: [
            'Choose Create account on the home page. Enter your email and a password of at least 8 characters, agree to the Terms of Service, pass the robot check and press Create account.',
            'A 6-digit code is emailed to you. Type it into the box that opens. If it is slow, check your spam folder, then press Send a new code (it is available a minute after the last one).',
            'You can also sign in with Google or Discord from the same page.',
            'Next time, choose Log in. If you forget your password, choose Forgot password on the log-in page, enter your email and open the link we send. The link works once, and only for a short time.',
          ],
        },
        'After you sign in you are on the Dashboard. The bar along the top has search, Feedback, Help, your notifications and your account. The rail on the left goes to the Dashboard, My Tasks, My Schedule, Productivity and Settings.',
      ],
    },
    {
      title: '2. The Dashboard',
      blocks: [
        'The Dashboard shows your lists as cards, a calendar for the day, and a panel on the right. The panel has two tabs. Your Tasks is where you can add a task and filter what you see. Last Activity lists the tasks you completed and the changes Taskflo AI (ORA) made.',
      ],
    },
    {
      title: '3. Lists and tasks',
      blocks: [
        {
          list: [
            'Open My Tasks and pick a list from the bar at the top. To make a list, type its name in the Add a list box at the top and press Enter or the + button. The three dots beside the lists open a small menu of pictures for the list you have open: a plus to add a task, a pencil to rename it and a red bin to delete it.',
            'Deleting a list deletes every task in it, and that cannot be undone. Deleting a single task removes only that task.',
            'Open the three dots beside the lists and choose the plus to add a task under the list you have open. A box opens for the task, its list, when it is due and a reminder, if you want one.',
            'Tick the box beside a task when it is done. Tick it again to reopen it. A task you have ticked stays in the list for an hour, then it leaves the list. It is not lost: Task history has it from the moment you ticked it.',
            'Use the pencil on a task to change its words, its due date, its priority (High, Medium, Low or None) or its reminder. A task that is past its date shows in red.',
            'Use the bin on a task to delete it. Taskflo asks first.',
            'Task history shows the tasks you completed and the ones you deleted from this device. You can clear it there.',
            'Press the / key anywhere to search your task and list names.',
          ],
        },
      ],
    },
    {
      title: '4. Reminders and notifications',
      blocks: [
        {
          list: [
            'To be reminded about a task, set Remind me to a date and time when you add or edit it.',
            'The reminder appears under the bell at the top of the page when it is due. If you allow it, it also arrives as a notification on your computer, and by email.',
            'The number on the bell is how many notifications you have not read. Press one to read it and go to it: a reminder for a task opens that task, an event opens My Schedule, and the number goes down by one. The double tick at the top of the card marks them all as read and takes the number away. A notification you have read stays in the card, in quieter words, for a day, and then it is gone from it.',
            'In Settings, under Notifications, there are three switches. Email notifications sends reminders to your email address. Push notifications shows them as notifications from your browser. Task reminders turns reminders on or off altogether.',
            'When you turn Push notifications on, your browser asks for permission. If you refuse, the switch stays off and the message tells you to allow notifications for the site in your browser settings.',
            'Once allowed, notifications arrive even when Taskflo is closed, as long as your browser is running. Switching the setting off, or logging out, stops them on that browser.',
          ],
        },
        'A switch only turns on when it can really work. If Taskflo cannot send email to your address yet, the Email notifications switch says so and stays off.',
      ],
    },
    {
      title: '5. My Schedule',
      blocks: [
        {
          list: [
            'My Schedule shows one month. Choose the month and the year from the two lists and it shows everything in them, day by day.',
            'Choose Add event, give it a title, a day and a time, and choose whether it is an Appointment (something fixed, such as the dentist) or a Time block (time you set aside for work). You can add the venue too.',
            'Click an event to open its details. You can change its title, its day and its start and end time, add or change the venue, or delete it there.',
            'My Schedule shows only your own events, the appointments and time blocks you added. Your tasks stay in My Tasks, and reminders reach you through the bell.',
            'Use the bin beside an event to remove it.',
          ],
        },
      ],
    },
    {
      title: '6. Productivity',
      blocks: [
        'Productivity counts your tasks that are done, open and overdue. Its chart has three smooth lines, for the tasks you added, completed and deleted each day: it shows the last 30 days to begin with, and you can choose 1W, 2W or 1M beside "Task in the last". A task you completed and later deleted still counts. Tap or point at a day to see its date and numbers. Your Settings page has an Activity map of your check-ins: a square for every day of the last year (the last six months on a phone), in blue, darker the more times you opened Taskflo that day. Opening Taskflo adds a visit to today, and coming back after half an hour or more away adds another. It counts from the day check-ins began, so earlier days are empty, and it does not depend on what you did in Taskflo.',
      ],
    },
    {
      title: '7. Taskflo AI (ORA)',
      blocks: [
        {
          list: [
            'Open it with the round button at the bottom right of any page in the app. Type what you want, or press the microphone in the chat to dictate it.',
            'It can add, change, complete, reopen and delete tasks, make, rename and delete lists, set and remove reminders, add and remove events, plan a day into time blocks, open a page for you and switch between light and dark.',
            'It makes the change as soon as you ask, deletions included, and tells you what it did. If your request could mean more than one thing, it asks which. It does not guess a date or a time, so say them.',
            'Changed your mind? Say or type “undo” within 30 seconds and everything is put back. After 30 seconds, change it back yourself on the page, or ask Taskflo AI (ORA) to.',
            'Things to try: “Add buy milk and call the garage to Home and errands.” “Remind me to call Sandra on Friday at 3.” “Plan my day around the dentist at 1.” “I finished the pricing page copy.” “What do I have today?” “Which tasks are overdue?”',
          ],
        },
        'To talk to it instead of typing, open the Settings page and use the button beside Taskflo AI (ORA). Under Voice & listening, turn on Microphone on this device and Respond when I say ORA, and allow the microphone when your browser asks. Then say its name, with what you want or on its own. It greets you by your first name and keeps listening for up to 50 seconds, so you can carry on talking. Saying thanks ends it. It needs a browser with speech recognition, such as Chrome or Edge. Audio is never recorded.',
        'A message you type is always answered in text. Spoken replies are only for what you say or dictate, and Read replies aloud is off until you turn it on under Voice & responses.',
        {
          list: [
            'Personalize Voice: names to add under My words, and corrections for words it keeps getting wrong.',
            'Voice & responses: whether replies are read aloud, the volume, the speaking style and the reply length.',
          ],
        },
      ],
    },
    {
      title: '8. Your account and settings',
      blocks: [
        {
          list: [
            'Settings opens your profile. Edit profile changes your name, username, bio (a short line about you, up to 160 characters, shown under your name) and phone number, Change email changes your email, the camera on your picture changes your profile picture, and the pencil on the banner changes the banner.',
            'The last card on the page is for your account. If you sign in with an email and a password it lets you change that password. Delete permanently removes your account and everything in it, and asks for your password first (if you sign in with Google or Discord, the button is the confirmation). To log out, use the menu on your picture.',
            'Your account menu (your picture, top right) has Theme, for light or dark, and Timezone.',
            'Feedback, in the top bar, sends a message to the team.',
          ],
        },
      ],
    },
    {
      title: '9. Help, keys and accessibility',
      blocks: [
        {
          list: [
            'The Help button in the top bar lists common problems by topic: Signing in, Tasks and schedule, Asking Taskflo AI (ORA), and Voice and microphone. When a support address has been set, Email support opens a new message to the team: in Gmail on a computer, in your mail app on a phone or tablet.',
            'Press / to search and Escape to close a panel or a menu. Everything can be reached with the keyboard.',
            'If your device is set to reduce motion, Taskflo keeps its animations calm.',
          ],
        },
      ],
    },
    {
      title: '10. Your information',
      blocks: [
        'What you make is saved to your account and is private to it. The Privacy Policy and the Security Policy, linked at the foot of every page and in Settings, explain what is kept, who else handles it and how it is protected.',
      ],
    },
  ],
}
