import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../app/AuthProvider'
import { useStore } from '../../../app/DataProvider'
import { Button } from '../../../components/ui/Button'
import { ConfirmDialog } from '../../../components/ui/Dialog'
import { useAction } from '../../../hooks/useAction'
import { clearChat } from '../../ai-assistant/chatMemory'
import { TWIN } from '../../ai-assistant/twin'
import { daysLabel, KEEP_OPTIONS, minutesLabel } from '../labels'
import { CHAT_END_MINUTES, KEEP_DAYS } from '../oraSettings'
import { Group, PermissionText, Row, Rows, SelectRow, SwitchRow, useOra } from '../ui'
import { useMicPermission } from '../useMic'

/**
 * The privacy and security statement, in the owner's six sections, followed by their closing commitment. Every line is something the app
 * does. Where the statement promises a control (the microphone, how long things are kept, deleting, downloading) the control is right
 * under it, so nothing here is only words. What the app does not have (two-factor sign-in, a list of devices, login monitoring, a voice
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
  const { user } = useAuth()
  const store = useStore()
  const { account, save, device, setDevice } = useOra()
  const permission = useMicPermission()
  const [confirm, setConfirm] = useState(false)
  const [deleted, setDeleted] = useState<number | null>(null)
  const [cleared, setCleared] = useState(false)
  const [confirmChats, setConfirmChats] = useState(false)
  const delChats = useAction()
  const del = useAction()
  const finished = store.actions.filter((a) => a.status !== 'proposed').length

  const exportData = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      note: `${TWIN.full}'s settings and activity log. Audio is never recorded, so there is none to export.`,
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
          <li>Personal information is not shared without your authorisation. Asking {TWIN.full} something is one such authorisation: your message and a summary of your open tasks, schedule and reminders (titles, times, lists and priorities) are sent to the AI provider that writes the reply.</li>
          <li>You have control over your stored information.</li>
        </Points>
      </Group>

      <Group title={`2. ${TWIN.full} Voice Privacy`}>
        <Points>
          <li>Microphone access requires your permission: the browser asks for it, and the switch below turns it off for this device.</li>
          <li>You can enable or disable voice activation at any time, under Voice &amp; listening.</li>
          <li>Voice is turned into text by your browser’s own speech recognition, which may send it to the browser maker’s speech service. Taskflo never receives or keeps the audio.</li>
          <li>No voice history is kept, because audio is never recorded. Dictated words, and a request said right after its name, become text like a typed message, and are kept only as part of a conversation, which you can delete.</li>
          <li>{TWIN.full} does not listen without authorised activation: it is off until you turn it on, and it listens only while Taskflo is open and in view.</li>
        </Points>
        <Controls>
          <SwitchRow label="Microphone on this device" checked={device.micAllowed} onChange={(v) => setDevice({ micAllowed: v })} />
          <Row label="Browser permission">
            <span className="text-[14px]"><PermissionText permission={permission} /></span>
          </Row>
        </Controls>
      </Group>

      <Group title={`3. ${TWIN.full} Permissions`}>
        <Points>
          <li>{TWIN.full} can reach only your own tasks, lists, schedule and reminders, under your own sign-in. The database refuses anything else, and it has no access to email, files, calendars or other applications.</li>
          <li>Sensitive actions require your confirmation: nothing is saved until you approve it, deletions included.</li>
          <li>There are no standing permissions to revoke. Every change is proposed first, and you can dismiss it.</li>
          <li>{TWIN.full} operates within its authorised capabilities: it cannot pay, send, publish or change your security.</li>
          <li>Unauthorised actions are restricted. The server checks every change, not the AI model.</li>
        </Points>
      </Group>

      <Group title="4. Account Security">
        <Points>
          <li>You sign in with your password, which you can change, and you can log out, at any time in <Link to="/app/settings" className={LINK}>Settings</Link>.</li>
          <li>A new account is confirmed with a 6-digit code before anyone is let in.</li>
          <li>Each account is protected in the database itself, so one account cannot read another’s records.</li>
        </Points>
      </Group>

      <Group title="5. Data Protection">
        <Points>
          <li>Everything sent between your browser and Taskflo travels over an encrypted (HTTPS) connection.</li>
          <li>Online, your data is stored in a database where each account can read only its own records. In demo mode it stays in this browser.</li>
          <li>The key for the AI model stays on the server. It is never sent to your browser.</li>
          <li>You choose how long conversations and the activity log are kept. Tasks, lists and reminders stay until you delete them.</li>
        </Points>
        <Controls>
          <SelectRow label="Keep the conversation" value={account.chatKeep} options={KEEP_OPTIONS} onChange={(v) => void save({ chatKeep: v })}
            hint="Choosing “Do not keep it” also deletes what was kept." />
          <SelectRow label="End the conversation after being idle for" value={account.chatEndsMin}
            options={CHAT_END_MINUTES.map((m) => ({ value: m, label: m === 0 ? 'Never' : minutesLabel(m) }))} onChange={(v) => void save({ chatEndsMin: v })} />
          <SelectRow label="Delete activity automatically after" value={account.activityKeepDays}
            options={KEEP_DAYS.map((d) => ({ value: d, label: daysLabel(d) }))} onChange={(v) => void save({ activityKeepDays: v })} />
        </Controls>
      </Group>

      <Group title="6. User Control">
        <p className="mb-2 text-[14px] leading-6 text-ink2">You can:</p>
        <Points>
          <li>Review and update your personal information, in <Link to="/app/settings" className={LINK}>Settings</Link>.</li>
          <li>Approve or dismiss every change {TWIN.full} proposes.</li>
          <li>Choose whether conversations are remembered, and where.</li>
          <li>Clear your conversation and activity history.</li>
          <li>Download {TWIN.full}’s settings and activity log, or delete your account and everything in it, in <Link to="/app/settings" className={LINK}>Settings</Link>.</li>
        </Points>
        <Controls>
          <Row label="Delete all conversations">
            <div className="flex items-center gap-3">
              {cleared && <span role="status" className="text-[13px] text-accent">Deleted</span>}
              <Button variant="secondary" onClick={() => { delChats.clear(); setConfirmChats(true) }}>Delete conversations</Button>
            </div>
          </Row>
          <Row label="Delete the activity log" hint={`${finished} finished ${finished === 1 ? 'entry' : 'entries'}`}>
            <div className="flex items-center gap-3">
              {deleted !== null && <span role="status" className="text-[13px] text-accent">{deleted} deleted</span>}
              <Button variant="secondary" onClick={() => { del.clear(); setConfirm(true) }} disabled={finished === 0}>Delete activity</Button>
            </div>
          </Row>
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

      {confirmChats && (
        <ConfirmDialog title="Delete all conversations?" confirmLabel="Yes, delete them" busy={delChats.busy} error={delChats.error} onClose={() => setConfirmChats(false)}
          onConfirm={() => void delChats.run(async () => { if (user) clearChat(user.id); setCleared(true); setConfirmChats(false) })}
          body={<p>This permanently deletes every conversation you have had with {TWIN.full}, and empties the chat window. Your tasks, schedule and activity log are not touched.</p>} />
      )}

      {confirm && (
        <ConfirmDialog title={`Delete the activity of ${TWIN.full}?`} confirmLabel="Delete activity" busy={del.busy} error={del.error} onClose={() => setConfirm(false)}
          onConfirm={() => void del.run(async () => { setDeleted(await store.deleteActivity()); setConfirm(false) })}
          body={<p>This permanently deletes {finished} finished {finished === 1 ? 'entry' : 'entries'} from the activity log. Changes still waiting for your approval stay. Tasks, reminders and everything else are not touched.</p>} />
      )}
    </div>
  )
}
