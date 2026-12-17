import { useState } from 'react'
import { useAuth } from '../../../app/AuthProvider'
import { useStore } from '../../../app/DataProvider'
import { Button } from '../../../components/ui/Button'
import { ConfirmDialog } from '../../../components/ui/Dialog'
import { useAction } from '../../../hooks/useAction'
import { TWIN } from '../../ai-assistant/twin'
import { setWakeOn, wakeSupported } from '../../ai-assistant/wake'
import { useEngine, useOnline } from '../hooks'
import { KEEP_OPTIONS, LEVEL_NAMES } from '../labels'
import { CONTEXT_MESSAGES, freshOra, recognitionLang, resetOraDevice } from '../oraSettings'
import { canSpeak, useVoices } from '../voice'
import { Facts, Group, NotAvailable, Pill, Row, Rows, useOra } from '../ui'
import { micSupported, useMicPermission } from '../useMic'

/** For people who need to look under the bonnet. Nothing here is needed to use ORA. */
export function Advanced() {
  const { user, mode } = useAuth()
  const { actions } = useStore()
  const { account, save, device } = useOra()
  const engine = useEngine()
  const online = useOnline()
  const voices = useVoices()
  const permission = useMicPermission()
  const [confirm, setConfirm] = useState(false)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const reset = useAction()

  // What gets copied is shown below it, word for word. Counts only for anything personal: no names, words, tasks or ids.
  const report = JSON.stringify({
    app: 'TaskFlow AI',
    storage: mode,
    assistant: engine?.kind ?? 'none',
    online,
    browser: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    speechRecognition: wakeSupported(),
    speechVoices: voices.length,
    speaks: canSpeak(),
    microphoneApi: micSupported(),
    microphonePermission: permission,
    recognitionLanguage: recognitionLang(account),
    ora: {
      level: account.level, paused: account.paused, style: account.style, length: account.length,
      chatKeep: account.chatKeep, sensitivity: account.sensitivity, waitSec: account.waitSec,
      autoRules: Object.entries(account.rules).filter(([, v]) => v === 'auto').map(([k]) => k),
      vocabularyCount: account.vocabulary.length, correctionsCount: account.pronunciations.length,
    },
    device: { micAllowed: device.micAllowed, readAloud: device.readAloud, soundEffects: device.soundEffects },
    activity: Object.fromEntries(['proposed', 'applied', 'rejected', 'failed'].map((s) => [s, actions.filter((a) => a.status === s).length])),
  }, null, 2)

  const copy = async () => {
    try { await navigator.clipboard.writeText(report); setCopied('yes') } catch { setCopied('no') }
  }

  const doReset = () => void reset.run(async () => {
    if (!(await save(freshOra()))) throw new Error('Could not reset your account settings, so nothing was changed. Try again')
    resetOraDevice(user!.id)
    setWakeOn(user!.id, false)
    setConfirm(false)
  })

  return (
    <div className="grid gap-6">
      <Group title="How speech and replies work here" intro="Each step uses what your browser already has. TaskFlow sits in the middle and keeps none of it.">
        <Facts items={[
          { name: 'Order', value: 'Your browser turns speech into text. The assistant answers in text. Your browser reads the answer aloud.' },
          { name: 'Speech to text', value: wakeSupported() ? 'Your browser’s own recogniser. Chrome and Edge send speech to their maker’s service to do it' : 'Not available in this browser' },
          { name: 'Text to speech', value: canSpeak() ? `Your browser’s voices (${voices.length} found)` : 'Not available in this browser' },
          { name: 'Waiting for a pause in your voice', value: 'After its name is heard, the outline stays out until three seconds pass with no voice' },
          { name: 'Interrupting', value: 'Typing, dictating or sending stops speech. So do the Stop button and Escape' },
        ]} />
      </Group>

      <Group title="Memory and context">
        <Facts items={[
          { name: 'This chat', value: `Remembers the last ${CONTEXT_MESSAGES} messages, ${KEEP_OPTIONS.find((o) => o.value === account.chatKeep)!.label.toLowerCase()}` },
          { name: 'Between chats', value: 'Nothing. It reads your tasks and schedule fresh each time you ask' },
        ]} />
        <p className="meta mt-2">Change these in Privacy. Clear the chat there too.</p>
      </Group>

      <Group title="Connection">
        <Facts items={[
          { name: 'Now', value: online ? <Pill tone="ok">Online</Pill> : <Pill tone="warn">Offline</Pill> },
          { name: 'Storage', value: mode === 'supabase' ? 'Supabase, synced across your devices' : 'Demo mode: this browser only' },
          { name: 'If you go offline', value: engine?.kind === 'ai' ? 'The online assistant cannot answer and changes cannot be saved. Try again when the connection is back' : 'The basic helper keeps working, because it runs on this device' },
        ]} />
      </Group>

      <Group title="Diagnostic report" intro="What to send if something is not working. It holds settings and counts only: no names, tasks, words or account details.">
        <textarea readOnly aria-label="Diagnostic report" value={report} rows={10}
          className="mt-2 w-full rounded-control border border-line bg-raised p-3 font-mono text-[12px] leading-5 text-ink2" />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => void copy()}>Copy report</Button>
          {copied === 'yes' && <span role="status" className="text-[13px] text-accent">Copied</span>}
          {copied === 'no' && <span role="status" className="text-[13px] text-danger">Your browser would not let this page copy. Select the text above and copy it.</span>}
        </div>
      </Group>

      <Group title="Reset">
        <Rows>
          <Row label={`Reset ${TWIN.name}'s settings`} hint={`Puts everything on these pages back to how it was at the start: Level 2 (${LEVEL_NAMES[2].toLowerCase()}), your words and corrections removed, listening for its name off. Your tasks, schedule, chat and activity are not touched.`}>
            <Button variant="danger" onClick={() => { reset.clear(); setConfirm(true) }}>Reset settings</Button>
          </Row>
        </Rows>
      </Group>

      <Group title="Not available" intro="Controls the specification lists for expert or administrator use that this version has nothing behind.">
        <Rows>
          <NotAvailable title="Choosing speech services, voice models, audio formats and sample rate">Speech is handled entirely by your browser, which does not let a page choose any of these.</NotAvailable>
          <NotAvailable title="Turn detection, minimum speech length and audio buffering">The browser decides when you have finished a phrase.</NotAvailable>
          <NotAvailable title="Scheduled, recurring and conditional commands, and workflows">ORA acts only when you ask. Reminders are the one thing that happens later, and they are ordinary reminders.</NotAvailable>
          <NotAvailable title="Latency targets, retry backoff, resource limits and provider health monitoring">There is one provider and each request is single and short. The connection test (AI engine) is the health check.</NotAvailable>
          <NotAvailable title="Live logs, transcript inspector, request metadata and test simulator">These show other people&apos;s data and need an administrator role, which this app does not have. The report above is what a person can safely share.</NotAvailable>
        </Rows>
      </Group>

      {confirm && (
        <ConfirmDialog title={`Reset ${TWIN.name}'s settings?`} confirmLabel="Reset settings" busy={reset.busy} error={reset.error} onClose={() => setConfirm(false)} onConfirm={doReset}
          body={<p>All of {TWIN.name}&apos;s settings go back to their defaults, on this device and on your account. Tasks, schedule, chat and activity stay as they are.</p>} />
      )}
    </div>
  )
}
