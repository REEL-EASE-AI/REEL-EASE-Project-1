import { useState } from 'react'
import { ConfirmDialog } from '../../../components/ui/Dialog'
import { Button } from '../../../components/ui/Button'
import { Notice } from '../../../components/ui/Notice'
import { useStore } from '../../../app/DataProvider'
import { TWIN } from '../../ai-assistant/twin'
import { ago, KIND_LABELS } from '../labels'
import { stopSpeaking } from '../voice'
import { Facts, Group, NotAvailable, Pill, Row, Rows, SwitchRow, useOra } from '../ui'
import { useEmergencyStop } from '../useStop'

const STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'off' }> = {
  proposed: { label: 'Waiting', tone: 'off' }, applied: { label: 'Saved', tone: 'ok' }, rejected: { label: 'Dismissed', tone: 'off' }, failed: { label: 'Failed', tone: 'warn' },
}

export function Commands() {
  const { account, save } = useOra()
  const { actions } = useStore()
  const stop = useEmergencyStop()
  const [confirm, setConfirm] = useState(false)
  const recent = actions.slice(0, 5)

  return (
    <div className="grid gap-6">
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

      <Group title="How changes are carried out">
        <Facts items={[
          { name: 'Order', value: 'One at a time, each when you approve it (or, at Level 3, when it is proposed).' },
          { name: 'Duplicates', value: 'A change can be applied once. A second attempt, such as a double click, is refused.' },
          { name: 'Confirmation', value: 'Shown as saved only after the database confirms it. If it does not, the change is marked Failed with the reason, and nothing is saved.' },
          { name: 'Stopping', value: 'Pause or Emergency stop above. A change is a single quick save, so there is nothing running to cancel once it is approved.' },
          { name: 'Notifications', value: `${TWIN.name} tells you in the chat when something is saved or failed, and its button shows a dot while a change is waiting for you.` },
        ]} />
      </Group>

      <Group title="Latest commands">
        {recent.length === 0 ? <p className="meta mt-2">Nothing yet. What ORA proposes or does is listed here.</p> : (
          <ul className="ruled mt-1">
            {recent.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="break-words text-[14px] leading-5">{a.summary}</p>
                  <p className="meta mt-0.5">{KIND_LABELS[a.kind]} · {ago(a.created_at)}{a.error ? ` · ${a.error}` : ''}</p>
                </div>
                <Pill tone={STATUS[a.status]!.tone}>{STATUS[a.status]!.label}</Pill>
              </li>
            ))}
          </ul>
        )}
      </Group>

      <Group title="Not available">
        <Rows>
          <NotAvailable title="Parallel execution and a limit on active tasks">It does one thing at a time, so there is nothing to run side by side or to limit.</NotAvailable>
          <NotAvailable title="Automatic retries, timeouts and failure rules">A failed change is shown with its reason and you decide whether to ask again. Nothing is retried behind your back, because a retry could save something twice.</NotAvailable>
          <NotAvailable title="Task priorities and resuming failed tasks">Changes are not queued, so there is no order to set and nothing half-done to resume.</NotAvailable>
        </Rows>
      </Group>

      {confirm && (
        <ConfirmDialog title="Stop everything now?" confirmLabel="Stop everything" busy={stop.busy} error={stop.error} onClose={() => setConfirm(false)}
          onConfirm={() => void stop.run().then((ok) => { if (ok) setConfirm(false) })}
          body={<p>This pauses {TWIN.name}, silences it, and dismisses every change waiting for your approval, so none can be approved later by mistake. Changes already saved stay as they are.</p>} />
      )}
    </div>
  )
}
