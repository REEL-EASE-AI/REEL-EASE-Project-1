import type { DocumentContent } from './DocumentPage'

/**
 * The Privacy Policy. Everything it says is something Taskflo really does: what is stored (supabase/migrations), what Taskflo AI (ORA) sends
 * to an AI provider (the same list the assistant's own Privacy & security page gives), and what stays in the browser. When one of those
 * changes, this changes with it.
 */
export const PRIVACY: DocumentContent = {
  title: 'Privacy Policy',
  updated: '23 December 2026',
  subject: 'Taskflo privacy question',
  intro:
    'This Privacy Policy explains what Taskflo keeps about you, why, who else handles it, and what you can do about it. Taskflo is an evaluation prototype built by the ReelEase team for the African Technology Forum (ATF) AI Challenge, so this page is short and specific: it says what the app does today, not what a larger service might promise.',
  sections: [
    {
      title: '1. Who we are and what this covers',
      blocks: [
        'Taskflo is built and run by the ReelEase team (“ReelEase”, “we”, “us”). There is not yet a registered company, postal address or data protection officer behind it. This is the standalone Privacy Policy that section 15 of the Terms of Service refers to, and it should be read with them.',
        'It covers the Taskflo web app online, with an account, including its assistant, Taskflo AI (ORA), and the emails and notifications Taskflo sends. A copy of Taskflo running in demo mode, without an online database, keeps everything in your browser only and sends nothing to us.',
      ],
    },
    {
      title: '2. What we keep about you',
      blocks: [
        {
          table: {
            head: ['Information', 'What it is and why we keep it'],
            rows: [
              ['Your account', 'Your email address and password, and your name, username, phone number and profile picture if you add them. They let you sign in and make the app yours. Your password is kept by our sign-in provider only as a scrambled value that cannot be turned back into the password. A phone number is kept as you typed it, and we do not use it to send you anything. A profile picture is shrunk to a small square in your browser and kept in your settings.'],
              ['Google or Discord sign-in', 'If you sign in with one of them, it tells us your email address and basic profile details such as your name and picture. We never receive your password for it.'],
              ['Lists and tasks', 'List names, the words of each task, its due date and priority, whether it is done, and when it was made or finished.'],
              ['Schedule and reminders', 'Events and time blocks with their times, and reminders with their titles and times and whether they have been sent.'],
              ['Your settings', 'Your day hours, notification switches, other preferences and the settings for Taskflo AI (ORA), such as language, reply style, how long things are kept and the names you added under My words.'],
              ['What Taskflo AI (ORA) keeps', 'Short notes it keeps when you tell it something lasting about yourself, which you can read, delete and switch off. Also a log of the changes it made for you: what changed, when, and whether it worked.'],
              ['Notification details', 'For email reminders, your email address. For browser notifications, an address and keys your browser gave us, so that a reminder can reach that browser. They are removed when you switch browser notifications off or log out on that browser.'],
              ['Feedback', 'What you write in the Feedback box, the part of the app you were in (never the name of a list or a task) and the time. It is also emailed to the team’s support inbox, with the email address on your account so the team can reply. Only the ReelEase team can read it.'],
              ['Technical records', 'Our database and hosting providers keep ordinary server logs, such as your IP address, the time and the kind of browser, to run the service, keep it secure and find faults. Taskflo itself adds no advertising or analytics trackers.'],
              ['The robot check', 'When you sign up or log in, Cloudflare Turnstile checks that you are a person. Cloudflare looks at signals from your browser to decide, under its own privacy policy. We receive only whether you passed.'],
            ],
          },
        },
      ],
    },
    {
      title: '3. What stays in your browser',
      blocks: [
        'Some things are kept on your own device and are not sent to us:',
        {
          list: [
            'Your sign-in, so that you stay logged in, and your choice of light or dark theme.',
            'The device settings for Taskflo AI (ORA), such as whether the microphone is on for this computer.',
            'Your conversations with Taskflo AI (ORA) and the list of earlier ones. By default they stay in the open browser tab and are gone when you close it. You can choose to keep them on this device instead, or not at all.',
            'A short list of the tasks you deleted, so that the task history can show them (up to 200, on this device only).',
            'Copies of Taskflo’s own pages and files, so that it opens quickly and can show its loading screen when you are offline. They hold no tasks or personal records.',
          ],
        },
        'We do not use advertising or tracking cookies. What your browser stores is used only to make Taskflo work.',
      ],
    },
    {
      title: '4. Taskflo AI (ORA) and the AI providers',
      blocks: [
        'When you ask Taskflo AI (ORA) something, your request goes through our server to an AI provider that writes the reply. The providers are Google Gemini and OpenAI, as named in the Terms of Service; which one answers depends on how the service is set up at the time.',
        'What is sent is your message, your first name (never your email address), what it has learned about you (only while learning is on), the names and terms you added under My words, your tone, length and language choices, your day hours and time zone, and a summary of your open tasks, schedule and reminders (titles, times, lists and priorities).',
        'We never send your password or your email address, and we do not use what you write to train any model of our own. What a provider does with the text is set by its own terms and privacy policy. Please do not type passwords, financial details or other sensitive information into tasks or into the assistant.',
        'Voice is turned into text by your browser’s own speech recognition, which may send what you say to the browser maker’s speech service. Taskflo never receives or keeps the audio; it receives only the text. Taskflo AI (ORA) listens only when you have turned it on, and only while Taskflo is open and in view.',
      ],
    },
    {
      title: '5. How we use it',
      blocks: [
        {
          list: [
            'To show your lists, tasks and schedule on every device you sign in on.',
            'To send the reminders and notifications you switch on.',
            'To let Taskflo AI (ORA) answer you and make the changes you ask for.',
            'To keep accounts and data safe: checking sign-ins, stopping abuse, and finding and fixing faults.',
            'To read feedback and improve Taskflo, and to evaluate it within the ATF AI Challenge, as the Terms of Service allow.',
          ],
        },
        'We do not sell your information, show advertising, or build profiles to pass on to others.',
        'People on the ReelEase team who have access to the project’s database could technically see stored records. They use that access only to run, secure, repair and evaluate Taskflo.',
      ],
    },
    {
      title: '6. Who else handles your information',
      blocks: [
        {
          table: {
            head: ['Provider', 'What it does with your information'],
            rows: [
              ['Supabase', 'Sign-in, the database that stores your records, the server functions behind Taskflo AI (ORA), reminders and account deletion, and the sign-in and password emails. The database is hosted in the European Union (Ireland).'],
              ['Google Gemini and OpenAI', 'Write the replies of Taskflo AI (ORA) from what section 4 lists.'],
              ['Cloudflare', 'Runs the robot check at sign-up and log-in.'],
              ['Resend', 'Delivers reminder emails to the address on your account, each with the reminder’s title and time, and sends each piece of feedback to the team’s support inbox.'],
              ['Your browser’s push service', 'Carries browser notifications to your device (Google, Mozilla, Apple or Microsoft, depending on your browser). The message is encrypted, so the service cannot read it.'],
              ['Google and Discord', 'Only if you choose to sign in with them.'],
              ['Hosting providers', 'Host Taskflo’s web pages and server code. They are named in section 10 of the Terms of Service.'],
            ],
          },
        },
        'These providers work independently under their own terms and privacy policies. We may also disclose information where the law requires it.',
      ],
    },
    {
      title: '7. How long we keep it',
      blocks: [
        {
          list: [
            'Your lists, tasks, schedule, reminders and settings stay until you delete them. Deleting a list deletes the tasks in it.',
            'The notes Taskflo AI (ORA) keeps about you stay until you delete them. Clearing your conversations does not delete them.',
            'Its activity log stays until you delete it, or for the number of days you choose in its settings.',
            'Conversations are kept the way you chose: in the open tab (the default), on this device, or not at all.',
            'Feedback stays until your account is deleted. The copy emailed to the team stays in its inbox until the team deletes it.',
            'Text sent to an AI provider is kept by that provider under its own policy.',
          ],
        },
        'If you delete your account, your lists, tasks, schedule, reminders, assistant activity, notes, settings, feedback and notification details are deleted with it. Copies in backups, server logs and our providers’ caches can last a little longer, until they clear on their own schedules.',
      ],
    },
    {
      title: '8. Your choices and rights',
      blocks: [
        'You can:',
        {
          list: [
            'See and change your details in Settings: name, username, email, phone, picture and password.',
            'Download the settings of Taskflo AI (ORA), what it has learned about you and its activity log, under Privacy & security in its settings.',
            'Delete conversations and notes, and switch learning off, under History in its settings.',
            'Switch the microphone off for this device, and voice activation off, under Voice & listening.',
            'Switch email, browser and task-reminder notifications off in Settings.',
            'Delete your account in Settings, which asks for your password first.',
          ],
        },
        'Under the data protection law that applies to you (for people in Nigeria, the Nigeria Data Protection Act 2023) you may also have the right to ask what we hold about you, to have it corrected or deleted, to object to how it is used, and to complain to the data protection authority. Write to us at the address at the end of this page and we will answer as the law requires.',
      ],
    },
    {
      title: '9. Children',
      blocks: [
        'Taskflo is not made for young children, and we do not knowingly collect information from them. If you think a child has given us information, tell us and we will delete it. Anyone using Taskflo must follow the age and legal capacity rules of their country, as the Terms of Service say.',
      ],
    },
    {
      title: '10. Keeping your information safe',
      blocks: [
        'Records are kept apart by account at the database itself, traffic is encrypted, and secret keys never reach your browser. The Security Policy sets out how, and what to do if you find a weakness. No online service can promise perfect security.',
      ],
    },
    {
      title: '11. Changes to this policy',
      blocks: [
        'We may update this policy as Taskflo changes. The “Last updated” date above shows the latest version. If a change matters to you, we will tell active testers through the project communication channels where we can. Using Taskflo after an update means you have read it.',
      ],
    },
    {
      title: '12. Contact',
      blocks: [
        'Write to the address at the end of this page. If no address is shown there yet, use the project or challenge communication channels the ReelEase team has given you.',
      ],
    },
  ],
}
