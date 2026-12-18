import { Lock } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { ConfirmDialog, Dialog } from '../../../components/ui/Dialog'
import { Notice } from '../../../components/ui/Notice'
import { TWIN } from '../../ai-assistant/twin'
import { useEngine } from '../hooks'
import { AUTO_LABELS, LEVEL_NAMES } from '../labels'
import { AUTO_KINDS, type Level } from '../oraSettings'
import { stopSpeaking } from '../voice'
import { Group, Pill, RadioCards, Row, Rows, SelectRow, SwitchRow, useOra } from '../ui'
import { useEmergencyStop } from '../useStop'

const LEVELS: Array<{ value: Level | 4; title: string; text: string; locked?: boolean; tag?: string }> = [
  { value: 1, title: `Level 1: ${LEVEL_NAMES[1]}`, text: `${TWIN.name} prepares changes and shows them to you, but never applies one. Approving does nothing.` },
  { value: 2, title: `Level 2: ${LEVEL_NAMES[2]}`, text: `${TWIN.name} prepares each change and waits. Nothing is saved until you approve it.`, tag: 'Default' },
  { value: 3, title: `Level 3: ${LEVEL_NAMES[3]}`, text: `${TWIN.name} applies by itself the kinds of change you choose below, and still asks about the rest. Deleting always asks.` },
  { value: 4, title: 'Level 4: Full autonomy', text: `Not offered. ${TWIN.name} will not change anything with neither a rule you set nor your approval, and will not delete without asking, however it is configured.`, locked: true, tag: 'Not available' },
]

export function Permissions() {
  const { account, save } = useOra()
  const engine = useEngine()
  const [raise, setRaise] = useState(false)
  const stop = useEmergencyStop()
  const [confirm, setConfirm] = useState(false)

  const choose = (level: Level | 4) => {
    if (level === 4 || level === account.level) return
    if (level === 3) setRaise(true)
    else void save({ level })
  }
  const autos = AUTO_KINDS.filter((k) => account.rules[k] === 'auto')

  return (
    <div className="grid gap-6">
      <Group title="How much it may do on its own" intro="This is the one setting that decides whether a change is applied. It is checked by the server, not by the AI model, and the model is never told how to widen it.">
        <div className="mt-3">
          <RadioCards<Level | 4> label="Permission level" value={account.level} options={LEVELS} onChange={choose} />
        </div>
        {account.paused && <div className="mt-3"><Notice>{TWIN.name} is paused, which stops everything whatever the level. Resume it below.</Notice></div>}
        {engine?.kind === 'basic' && (
          <p className="meta mt-3">You are using the basic helper on this device, so these rules are applied by this page of TaskFlow on this computer. With the online assistant they are applied by the server.</p>
        )}
      </Group>

      <Group title="Changes it may apply by itself" intro={account.level === 3 ? 'Level 3 is on. Each kind below is either applied the moment it is proposed, or waits for you.' : 'These take effect only at Level 3. At other levels every change waits for you (or, at Level 1, is never applied).'}>
        <Rows>
          {AUTO_KINDS.map((k) => (
            <SelectRow key={k} label={AUTO_LABELS[k].title} hint={AUTO_LABELS[k].hint} value={account.rules[k]}
              options={[{ value: 'ask', label: 'Ask me first' }, { value: 'auto', label: 'Apply by itself' }]}
              disabled={account.level !== 3} onChange={(v) => void save({ rules: { ...account.rules, [k]: v } })} />
          ))}
          <Row label="Delete a task" hint="Removing something cannot be undone, so it is never automatic.">
            <Pill><Lock size={12} strokeWidth={1.75} aria-hidden="true" />Always asks</Pill>
          </Row>
        </Rows>
        {account.level === 3 && (
          <p role="status" className="mt-2 text-[13px] leading-5 text-ink2">
            {autos.length ? `Applied by itself right now: ${autos.map((k) => AUTO_LABELS[k].title.toLowerCase()).join(', ')}.` : 'Nothing is set to apply by itself, so it behaves like Level 2.'}
          </p>
        )}
      </Group>

      <Group title="Pause and emergency stop">
        <Rows>
          <SwitchRow label={`Pause ${TWIN.name}`} checked={account.paused}
            onChange={(v) => { if (v) stopSpeaking(); void save({ paused: v }) }}
            hint="While paused it does not listen for its name, does not answer, and applies nothing, even something you approve. Everything else in TaskFlow works as usual." />
          <Row label="Emergency stop" hint="Pauses it, silences it, and dismisses every change still waiting for your approval, in one step.">
            <Button variant="danger" onClick={() => { stop.clear(); setConfirm(true) }}>Stop everything</Button>
          </Row>
        </Rows>
        {stop.report && !confirm && <div className="mt-3"><Notice>{stop.report}</Notice></div>}
      </Group>

      {raise && (
        <Dialog title="Let it apply some changes by itself?" onClose={() => setRaise(false)} footer={
          <>
            <Button variant="secondary" onClick={() => setRaise(false)}>Not now</Button>
            <Button data-autofocus onClick={() => { setRaise(false); void save({ level: 3 }) }}>Turn on Level 3</Button>
          </>
        }>
          <div className="grid gap-2 text-ink2">
            <p>At Level 3, {TWIN.name} saves the kinds of change you set to “Apply by itself” the moment it proposes them, without asking. By default that is only adding tasks and setting reminders.</p>
            <p>It will say so in the chat each time. Deleting still always asks. You can go back to Level 2 here at any time.</p>
          </div>
        </Dialog>
      )}
      {confirm && (
        <ConfirmDialog title="Stop everything now?" confirmLabel="Stop everything" busy={stop.busy} error={stop.error} onClose={() => setConfirm(false)}
          onConfirm={() => void stop.run().then((ok) => { if (ok) setConfirm(false) })}
          body={<p>This pauses {TWIN.name}, silences it, and dismisses every change waiting for your approval, so none can be approved later by mistake. Changes already saved stay as they are.</p>} />
      )}
    </div>
  )
}
