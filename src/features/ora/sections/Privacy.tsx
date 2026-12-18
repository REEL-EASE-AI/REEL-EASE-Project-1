import { useState } from 'react'
import { useAuth } from '../../../app/AuthProvider'
import { useStore } from '../../../app/DataProvider'
import { Button } from '../../../components/ui/Button'
import { ConfirmDialog } from '../../../components/ui/Dialog'
import { useAction } from '../../../hooks/useAction'
import { clearChat } from '../../ai-assistant/chatMemory'
import { TWIN } from '../../ai-assistant/twin'
import { daysLabel, KEEP_OPTIONS, minutesLabel } from '../labels'
import { CHAT_END_MINUTES, KEEP_DAYS } from '../oraSettings'
import { Facts, Group, NotAvailable, PermissionText, Pill, Row, Rows, SelectRow, SwitchRow, useOra } from '../ui'
import { useMicPermission } from '../useMic'

export function Privacy() {
  const { mode, user } = useAuth()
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
      note: `${TWIN.name}'s settings and activity log. Audio is never recorded, so there is none to export.`,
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
      <Group title="What ORA keeps" intro="Listening is not recording. Here is everything that is kept, and where.">
        <Facts items={[
          { name: 'Audio recordings', value: <><Pill tone="ok">Never kept</Pill> <span className="ml-1 text-ink2">There is no setting to turn this on.</span></> },
          { name: 'What you say', value: 'Turned into text by your browser, which may send it to its maker’s speech service. TaskFlow never receives the audio. Dictated words just land in the message box like typing' },
          { name: 'The conversation', value: `${KEEP_OPTIONS.find((o) => o.value === account.chatKeep)!.label}. Change it under Chat history, below` },
          { name: 'Activity log', value: `What ORA proposed and what happened, ${mode === 'supabase' ? 'on your account' : 'in this browser'}. ${account.activityKeepDays ? `Deleted after ${account.activityKeepDays} days.` : 'Kept until you delete it.'}` },
          { name: 'These settings', value: 'On your account, so every device follows them. The exceptions stay on this device: the microphone switch, “Respond when I say ORA”, and the spoken-reply and sound choices' },
        ]} />
      </Group>

      <Group title="Microphone">
        <Rows>
          <SwitchRow label="Microphone on this device" checked={device.micAllowed} onChange={(v) => setDevice({ micAllowed: v })}
            hint="Off, and ORA never touches the microphone here: not for its name, not for dictation, not for a test." />
          <Row label="Browser permission" hint="The browser holds the final say. Change it from the lock or tune icon beside the address.">
            <span className="text-[14px]"><PermissionText permission={permission} /></span>
          </Row>
        </Rows>
      </Group>

      <Group title="Chat history" intro="Your conversations with ORA, listed in Conversation. Your tasks, schedule and the activity log are separate and are not affected.">
        <Rows>
          <SelectRow label="Keep the conversation" value={account.chatKeep} options={KEEP_OPTIONS} onChange={(v) => void save({ chatKeep: v })}
            hint="Where your conversations are kept so they are still there after a reload. Choosing “Do not keep it” also deletes what was kept." />
          <SelectRow label="End the conversation after being idle for" value={account.chatEndsMin}
            options={CHAT_END_MINUTES.map((m) => ({ value: m, label: m === 0 ? 'Never' : minutesLabel(m) }))} onChange={(v) => void save({ chatEndsMin: v })}
            hint="A chat nobody has touched for this long ends and moves to your list, so a new one starts fresh." />
          <Row label="Delete all conversations" hint="Empties the chat window and deletes every saved conversation. This cannot be undone.">
            <div className="flex items-center gap-3">
              {cleared && <span role="status" className="text-[13px] text-accent">Deleted</span>}
              <Button variant="secondary" onClick={() => { delChats.clear(); setConfirmChats(true) }}>Delete conversations</Button>
            </div>
          </Row>
        </Rows>
      </Group>

      <Group title="Activity" intro="The list of what ORA proposed, applied, was told to drop, or failed at. It includes the wording of those tasks and reminders.">
        <Rows>
          <SelectRow label="Delete activity automatically after" value={account.activityKeepDays}
            options={KEEP_DAYS.map((d) => ({ value: d, label: daysLabel(d) }))} onChange={(v) => void save({ activityKeepDays: v })}
            hint="Checked whenever TaskFlow opens. Changes still waiting for your approval are never deleted this way." />
          <Row label="Delete it now" hint={`${finished} finished ${finished === 1 ? 'entry' : 'entries'} in the activity log. Your tasks and reminders themselves are not touched.`}>
            <div className="flex items-center gap-3">
              {deleted !== null && <span role="status" className="text-[13px] text-accent">{deleted} deleted</span>}
              <Button variant="secondary" onClick={() => { del.clear(); setConfirm(true) }} disabled={finished === 0}>Delete activity</Button>
            </div>
          </Row>
          <Row label="Download my ORA data" hint="Your ORA settings and the activity log, as a file. There is no audio to include.">
            <Button variant="secondary" onClick={exportData}>Download</Button>
          </Row>
        </Rows>
      </Group>

      <Group title="Keys and access">
        <Facts items={[
          { name: 'Model key', value: 'Stored only in the server’s secrets. It is never sent to your browser and no screen can show it' },
          { name: 'What ORA can reach', value: 'Your own tasks, lists, schedule and reminders, under your own sign-in. The database refuses anything else' },
          { name: 'Who decides what it may do', value: 'Your permission level (Permissions & approvals), checked by the server. Not the AI model' },
          { name: 'Connected apps', value: 'None. ORA has no access to email, files, calendars or other services' },
        ]} />
        <Rows>
          <NotAvailable title="Voice authentication and extra verification for risky actions">ORA has no risky actions to verify: it cannot pay, send, publish or change your security, and deleting a task always needs your approval on screen.</NotAvailable>
          <NotAvailable title="Separate session timeout and device sessions">ORA has no sessions of its own. It uses your TaskFlow sign-in, which is managed in Settings, under your account.</NotAvailable>
        </Rows>
      </Group>

      {confirmChats && (
        <ConfirmDialog title="Delete all conversations?" confirmLabel="Yes, delete them" busy={delChats.busy} error={delChats.error} onClose={() => setConfirmChats(false)}
          onConfirm={() => void delChats.run(async () => { if (user) clearChat(user.id); setCleared(true); setConfirmChats(false) })}
          body={<p>This permanently deletes every conversation you have had with {TWIN.name}, and empties the chat window. Your tasks, schedule and activity log are not touched.</p>} />
      )}

      {confirm && (
        <ConfirmDialog title="Delete ORA's activity?" confirmLabel="Delete activity" busy={del.busy} error={del.error} onClose={() => setConfirm(false)}
          onConfirm={() => void del.run(async () => { setDeleted(await store.deleteActivity()); setConfirm(false) })}
          body={<p>This permanently deletes {finished} finished {finished === 1 ? 'entry' : 'entries'} from the activity log. Changes still waiting for your approval stay. Tasks, reminders and everything else are not touched.</p>} />
      )}
    </div>
  )
}
