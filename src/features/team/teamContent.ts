/**
 * The cards on the Our team page, one entry each. Everything here is something Taskflo already says about itself (the About page, the
 * Terms of Service, the guide): no person is named that the project has not named. To put a person on the page, add an entry with
 * their own words and, if they have one, a `photo` (a picture file imported from src/assets/team); a card without a photo draws its `art`.
 */
export type Art = 'logo' | 'assistant' | 'notebook' | 'undo' | 'private'

export interface Member {
  id: string
  /** What the card is called, in large letters. */
  name: string
  /** One short line under the name. */
  role: string
  /** What is drawn on the front when there is no photo. */
  art: Art
  /** A picture to show instead of the art. */
  photo?: string
  /** A sentence about them, at the foot of the card. */
  about: string
}

export const TEAM: Member[] = [
  {
    id: 'reelease',
    name: 'ReelEase',
    role: 'The development team',
    art: 'logo',
    about: 'Designs, builds and runs Taskflo, a notebook for your lists, tasks and schedule.',
  },
  {
    id: 'assistant',
    name: 'Taskflo AI (ORA)',
    role: 'The assistant',
    art: 'assistant',
    about: 'Reads your own tasks and dates, never invents a deadline, and makes the change as soon as you ask.',
  },
  {
    id: 'notebook',
    name: 'One notebook',
    role: 'Lists, tasks and schedule',
    art: 'notebook',
    about: 'Lists and tasks with due dates and priorities, a week calendar and reminders, all in one place.',
  },
  {
    id: 'undo',
    name: 'Take it back',
    role: 'Undo within 30 seconds',
    art: 'undo',
    about: 'Say “undo” within 30 seconds and everything is put back. After that, you change it back yourself.',
  },
  {
    id: 'private',
    name: 'Only yours',
    role: 'Private by design',
    art: 'private',
    about: 'Every record belongs to one account and is protected at the database. Audio is never recorded.',
  },
]
