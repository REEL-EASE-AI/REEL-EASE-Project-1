import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../../app/DataProvider'
import { Button } from '../../../components/ui/Button'
import { TWIN } from '../../ai-assistant/twin'
import { Group, Row, Rows, useOra } from '../ui'

/**
 * The privacy and security statement, in the owner's six sections, followed by their closing commitment. Every line is something the app
 * does. Where the statement promises a control (downloading) the control is right under it, so nothing here is only words. What the
 * app does not have (two-factor sign-in, a list of devices, login monitoring, a voice
 * history, permission levels, connected apps) is not claimed.
 */
function Points({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-6 text-ink2 marker:text-ink3">{children}</ul>
}

/** The controls that belong to a section, under its sentences. */
function Controls({ children }: { children: ReactNode }) {
  return <div className="mt-3 border-t border-line"><Rows>{children}</Rows></div>
}

const LINK = 'font-medium text-accent hover:underline'

export function Privacy() {
  const store = useStore()
  const { account, device } = useOra()

  const exportData = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      note: `${TWIN.full}'s settings, what it has learned about you, and activity log. Audio is never recorded, so there is none to export.`,
      accountSettings: account,
      deviceSettings: device,
      activity: store.actions,
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'ora-data.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="grid gap-6">
      <div className="card p-5 sm:p-6">
        <h2 className="text-[15px] font-semibold">Privacy &amp; security</h2>
        <p className="mt-2 text-[14px] leading-6 text-ink2">
          Taskflo is committed to protecting user information, maintaining data privacy and ensuring secure interactions across the platform. {TWIN.full}, your AI assistant, operates only within the permissions you give it, so you remain in control of your personal data, voice interactions and activities.
        </p>
      </div>

      <Group title="1. Data Privacy">
        <Points>
          <li>Personal information is kept private and protected.</li>
          <li>User data is only accessed for authorised purposes.</li>
          <li>Personal information is not shared without your authorisation. Asking {TWIN.full} something is one such authorisation: your message, your first name (never your email address), what it has learned about you (only while learning is on), the names and terms you added under My words, your tone, length and language choices, your day hours and time zone, and a summary of your open tasks, schedule and reminders (titles, times, lists and priorities) are sent to the AI provider that writes the reply.</li>
          <li>You have control over your stored information.</li>
        </Points>
      </Group>

      <Group title={`2. ${TWIN.full} Voice Privacy`}>
        <Points>
          <li>Microphone access requires your permission: the browser asks for it, and the switch under Voice &amp; listening turns it off for this device.</li>
          <li>You can enable or disable voice activation at any time, under Voice &amp; listening.</li>
          <li>Voice is turned into text by your browser’s own speech recognition, which may send it to the browser maker’s speech service. Taskflo never receives or keeps the audio.</li>
          <li>No voice history is kept, because audio is never recorded. Dictated words, a request said right after its name and, for up to 50 seconds after you call it, whatever you say next become text like a typed message, and are kept only as part of a conversation, which you can delete. The one thing kept apart from a conversation is a short note about you, described under Permissions.</li>
          <li>{TWIN.full} does not listen without authorised activation: it is off until you turn it on, and it listens only while Taskflo is open and in view.</li>
        </Points>
      </Group>

      <Group title={`3. ${TWIN.full} Permissions`}>
        <Points>
          <li>{TWIN.full} can reach only your own tasks, lists, schedule and reminders, under your own sign-in. The database refuses anything else, and it has no access to email, files, calendars or other applications.</li>
          <li>{TWIN.full} makes a change as soon as you ask for it, deletions included, and does not ask you to approve it first. You can take it back by saying or typing “undo” within 30 seconds. After that it cannot be undone from the chat.</li>
          <li>There are no standing permissions to revoke. {TWIN.full} changes your tasks, lists, schedule and reminders only when you ask it to, in a message or by voice, and never on its own. The one thing it may do unasked is keep a short note when you tell it something lasting about yourself: you can see, delete and switch off those notes in History.</li>
          <li>{TWIN.full} operates within its authorised capabilities: it cannot pay, send, publish or change your security.</li>
          <li>Unauthorised actions are restricted. The server checks every change, not the AI model.</li>
        </Points>
      </Group>

      <Group title="4. Data Protection">
        <Points>
          <li>Everything sent between your browser and Taskflo travels over an encrypted (HTTPS) connection.</li>
          <li>Online, your data is stored in a database where each account can read only its own records. In demo mode it stays in this browser.</li>
          <li>The key for the AI model stays on the server. It is never sent to your browser.</li>
          <li>By default, conversations stay in this browser tab and are gone when you close it. Tasks, lists and reminders stay until you delete them, and so do the notes it keeps about you: clearing your conversations does not delete those notes.</li>
        </Points>
      </Group>

      <Group title="5. User Control">
        <p className="mb-2 text-[14px] leading-6 text-ink2">You can:</p>
        <Points>
          <li>Review and update your personal information, in <Link to="/app/settings" className={LINK}>Settings</Link>.</li>
          <li>Take back a change {TWIN.full} has made, by saying or typing “undo” within 30 seconds.</li>
          <li>Clear your conversation history, in <Link to="/app/settings/ora/conversation" className={LINK}>History</Link>.</li>
          <li>Download {TWIN.full}’s settings, what it has learned about you, and activity log, below.</li>
        </Points>
        <Controls>
          <Row label={`Download my ${TWIN.full} data`}>
            <Button variant="secondary" onClick={exportData}>Download</Button>
          </Row>
        </Controls>
      </Group>

      <Group title="Our privacy commitment">
        <p className="text-[14px] leading-6 text-ink2">
          At Taskflo, we believe intelligent assistance should never compromise personal privacy. {TWIN.full} is designed to work for you, not independently of your control.
        </p>
        <p className="mt-3 text-[15px] font-semibold leading-6">Your data. Your permissions. Your control.</p>
      </Group>
    </div>
  )
}
