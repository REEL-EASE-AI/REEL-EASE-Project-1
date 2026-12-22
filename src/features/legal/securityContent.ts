import type { DocumentContent } from './DocumentPage'

/**
 * The Security Policy. Each line states something the code or the database really does (supabase/migrations, supabase/functions, public/sw.js),
 * and the limits are stated as plainly as the protections.
 */
export const SECURITY: DocumentContent = {
  title: 'Security Policy',
  updated: '21 December 2026',
  subject: 'Taskflo security report',
  intro:
    'This page says how Taskflo protects your account and your records, what we ask of you, and how to tell us about a weakness. It describes what Taskflo does today. Taskflo is an evaluation prototype, and no online service can promise perfect security, so we say plainly where the limits are.',
  sections: [
    {
      title: '1. Signing in and your account',
      blocks: [
        {
          list: [
            'A password needs at least 8 characters. It is handled by our sign-in provider, Supabase, which keeps only a scrambled version that cannot be turned back into the password.',
            'A new account is confirmed with a 6-digit code sent to your email. A code works once, and only for a short time.',
            'A link to reset a password works once, and only for a short time.',
            'A robot check (Cloudflare Turnstile) runs when you sign up or log in. Our server asks Cloudflare whether the check was passed, and does not simply take the browser’s word for it.',
            'Changing your password asks for the current one, and deleting your account asks for your password.',
            'You can sign in with Google or Discord instead. Taskflo never sees your password for them.',
            'Logging out stops that browser receiving your browser notifications.',
          ],
        },
      ],
    },
    {
      title: '2. How your records are kept apart',
      blocks: [
        {
          list: [
            'Everything you create belongs to one account. The database itself enforces this with row-level security, so a request for someone else’s records is refused whatever the app on the screen does.',
            'A task can only be attached to a list owned by the same account, and a record cannot be reassigned to another account.',
            'Your browser holds only a public key. It can read and change nothing without a signed-in session, and the powerful server key is never in the browser.',
            'We check the database with Supabase’s security advisers and have tightened permissions after them. A signed-in person may read and change their own rows and nothing more, and a signed-out visitor has no access to them.',
          ],
        },
      ],
    },
    {
      title: '3. Protecting data in transit and at rest',
      blocks: [
        {
          list: [
            'Everything sent between your browser and Taskflo travels over an encrypted HTTPS connection.',
            'Supabase encrypts the stored data on its disks.',
            'Your sign-in is kept in your browser. Anyone who can use your unlocked device could use it, so log out on a shared computer.',
          ],
        },
      ],
    },
    {
      title: '4. Taskflo AI (ORA) and safety',
      blocks: [
        {
          list: [
            'The assistant has no access of its own. It works under your sign-in, so the same rules apply to it as to everything else, and it cannot reach your email, files, calendars or other applications.',
            'The AI model only proposes a change. Our server checks it against your own saved settings, which it reads from the database and never from the request, and then makes it. The model does not write to your data itself.',
            'It cannot pay, send, publish or change your security settings.',
            'Any change it makes can be taken back by saying or typing “undo” within 30 seconds.',
            'The keys for the AI providers are kept on the server and never sent to your browser.',
            'Audio is never recorded. Your microphone is used only when you switch it on, and only while Taskflo is open and in view.',
          ],
        },
      ],
    },
    {
      title: '5. Keys and secrets',
      blocks: [
        {
          list: [
            'Every secret key (for the AI providers, for email, for push notifications and for the robot check) lives only in the server’s protected settings. None is in Taskflo’s code, in your browser or on its public pages.',
            'Our automated tests fail if a value shaped like a key turns up in the code.',
            'We replace a key if we think it may have been seen.',
          ],
        },
      ],
    },
    {
      title: '6. Reminders and notifications',
      blocks: [
        {
          list: [
            'A reminder email or notification carries the reminder’s title and time, and a way back to Taskflo.',
            'Browser notifications are encrypted from our server to your browser, so the push service that carries them cannot read them.',
            'Clicking a notification opens Taskflo only. It never opens a page on another site.',
            'A notification can appear on a locked screen, depending on your device’s settings. If a title is private, keep it short or switch notifications off.',
          ],
        },
      ],
    },
    {
      title: '7. What you can do',
      blocks: [
        {
          list: [
            'Use a password that is long, that you use nowhere else, and that you keep to yourself.',
            'Lock your device, keep your browser up to date, and log out on shared computers.',
            'Do not put passwords, financial details or other secrets into tasks, lists or the assistant, as the Terms of Service ask.',
            'Look at Last Activity on the Dashboard from time to time. If you see something you did not do, change your password.',
            'If you no longer want Taskflo to hold your records, delete your account in Settings.',
          ],
        },
      ],
    },
    {
      title: '8. Limits you should know about',
      blocks: [
        {
          list: [
            'Taskflo does not yet offer sign-in with an authenticator app or a security key.',
            'Taskflo is a prototype. Features may change or be unavailable, and we cannot promise it will never fail.',
            'People on the ReelEase team who administer the database could technically see stored records. We use that access only to run, secure, repair and evaluate Taskflo.',
            'The AI providers see the text the Privacy Policy lists. We cannot control what they do with it beyond their own terms.',
            'Deleting an account does not clear backups, server logs and provider caches at once. They clear on their own schedules.',
          ],
        },
      ],
    },
    {
      title: '9. Reporting a weakness',
      blocks: [
        'If you think you have found a weakness in Taskflo, please tell us first, at the address at the end of this page. If no address is shown there yet, use the project or challenge communication channels the ReelEase team has given you. Please say:',
        {
          list: [
            'what you found and where;',
            'the steps that show it, so that we can see it too;',
            'what you think someone could do with it;',
            'whether you saw anyone else’s information.',
          ],
        },
        'Please keep the report private and give us a reasonable time to fix the problem before you share it. Please do not read, change or delete other people’s information, disrupt the service, or run automated scanners at it. Section 9 of the Terms of Service asks that the live service is not probed or tested for weaknesses without our written permission, so ask us first if you want to test. If you only noticed something while using Taskflo normally, tell us.',
        'We cannot offer rewards. We will acknowledge a report as soon as we can, fix real problems in order of risk, and thank you by name if you would like that.',
      ],
    },
    {
      title: '10. If something goes wrong',
      blocks: [
        'If we learn that personal information held by Taskflo has been exposed, we will fix the cause, tell the people affected by email, and tell the data protection authority where the law requires it.',
      ],
    },
    {
      title: '11. Changes to this policy',
      blocks: [
        'We may update this policy as Taskflo changes. The “Last updated” date above shows the latest version.',
      ],
    },
  ],
}
