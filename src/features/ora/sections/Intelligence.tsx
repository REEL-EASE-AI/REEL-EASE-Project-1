import { useState } from 'react'
import { useAuth } from '../../../app/AuthProvider'
import { Button } from '../../../components/ui/Button'
import { useAction } from '../../../hooks/useAction'
import { Notice } from '../../../components/ui/Notice'
import { TWIN } from '../../ai-assistant/twin'
import { useEngine, useOnline } from '../hooks'
import { WAIT_SECONDS } from '../oraSettings'
import { Facts, Group, NotAvailable, Pill, Rows, SelectRow, useOra } from '../ui'

type Check = { ok: boolean; model: string; configured: boolean }

export function Intelligence() {
  const { mode } = useAuth()
  const { account, save } = useOra()
  const engine = useEngine()
  const online = useOnline()
  const test = useAction()
  const [result, setResult] = useState<Check | null>(null)
  const ai = engine?.kind === 'ai'

  const run = async () => {
    setResult(null)
    const r = await test.run(async () => { if (!engine?.ping) throw new Error('There is nothing to test'); return engine.ping() })
    if (r) setResult(r)
  }

  return (
    <div className="grid gap-6">
      <Group title="What answers you" intro={`${TWIN.name}'s voice, permissions and chat stay the same whichever engine is behind it.`}>
        <Facts items={[
          { name: 'Engine', value: ai ? 'Claude, by Anthropic' : 'Basic helper (no AI model)' },
          { name: 'Where it runs', value: ai ? 'On TaskFlow’s server, which asks the model for you' : 'On this device only. It understands a fixed set of commands such as adding a task or setting a reminder' },
          { name: 'Model', value: ai ? (result?.model ?? 'Set on the server. Press Test connection to see it') : 'None' },
          { name: 'Model key', value: ai ? 'Kept on the server. It is never sent to your browser, and nothing here can show it' : 'Not used' },
          { name: 'Answers from', value: 'Your own tasks and schedule, read when you ask. It is not trained on them' },
        ]} />

        <div className="mt-4 rounded-control border border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] font-medium">Test connection</p>
              <p className="meta mt-0.5">{ai ? 'Checks that the assistant service answers, that you are signed in to it, and that it has its model key. It does not send a question to the model.' : 'The basic helper runs here and has no connection to test.'}</p>
            </div>
            <Button variant="secondary" onClick={() => void run()} disabled={!ai || test.busy || !online}>{test.busy ? 'Testing…' : 'Test connection'}</Button>
          </div>
          {!online && ai && <p className="mt-2 text-[13px] text-ink2">You are offline. Connect to the internet to test.</p>}
          {result && (
            <p role="status" className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink2">
              {result.ok && result.configured ? <Pill tone="ok">Connected</Pill> : <Pill tone="warn">Not ready</Pill>}
              {result.ok && result.configured ? `The service answered and the model ${result.model} is set up.` : 'The service answered, but the model key is not set on the server yet, so it cannot reply.'}
            </p>
          )}
          {test.error && <div className="mt-3"><Notice tone="error">{test.error}</Notice></div>}
        </div>
      </Group>

      <Group title="Waiting">
        <Rows>
          <SelectRow label="Stop waiting for an answer after" value={account.waitSec}
            options={WAIT_SECONDS.map((s) => ({ value: s, label: s < 60 ? `${s} seconds` : `${s / 60} ${s === 60 ? 'minute' : 'minutes'}${s === 60 ? ' (default)' : ''}` }))}
            onChange={(v) => void save({ waitSec: v })}
            hint="If the assistant has not answered by then, the chat says so and you can try again. A late answer still appears when it arrives." />
        </Rows>
      </Group>

      <Group title="Providers" intro={mode === 'supabase' ? undefined : 'You are in demo mode, which uses the basic helper.'}>
        <Rows>
          <div className="flex items-start justify-between gap-4 py-3.5">
            <div className="min-w-0 sm:max-w-[28rem]">
              <p className="text-[14px] leading-5">Claude (Anthropic)</p>
              <p className="meta mt-1 !leading-[18px]">Managed by TaskFlow&apos;s server. You do not need a key of your own.</p>
            </div>
            <Pill tone={ai ? 'ok' : 'off'}>{ai ? 'In use' : 'Needs the online version'}</Pill>
          </div>
          <NotAvailable title="Gemini and ChatGPT">The server has a connection to Claude only. Adding another provider means adding it to the server, and then choosing it here. It is not something a setting on this page could switch on.</NotAvailable>
          <NotAvailable title="Your own API key">A key has to be stored encrypted on the server and never in a browser, and this version has no place to keep one. A ChatGPT or Claude subscription is separate from API access and would not work as a key anyway.</NotAvailable>
          <NotAvailable title="Backup provider, automatic failover and model routing">There is one provider and one model, so there is nothing to fail over to or to route between.</NotAvailable>
          <NotAvailable title="Maximum reply length, temperature, usage and cost">These are fixed on the server (replies are capped at 1,500 tokens). No usage or cost is recorded.</NotAvailable>
        </Rows>
      </Group>
    </div>
  )
}
