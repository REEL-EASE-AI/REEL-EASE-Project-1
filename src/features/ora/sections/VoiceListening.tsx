import { Mic, MicOff } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Notice } from '../../../components/ui/Notice'
import { TWIN } from '../../ai-assistant/twin'
import { useWakeLive } from '../hooks'
import { SENSITIVITY_BARS } from '../oraSettings'
import { LevelWave } from '../LevelWave'
import { Facts, Group, PermissionText, Rows, SwitchRow, useOra } from '../ui'
import { micSupported, useMicPermission, useMicTest } from '../useMic'

export function VoiceListening() {
  const { device, setDevice } = useOra()
  const wake = useWakeLive()
  const permission = useMicPermission()

  return (
    <div className="grid gap-6">
      <Group label="Listening">
        <Rows>
          <SwitchRow label="Microphone on this device" checked={device.micAllowed} onChange={(v) => setDevice({ micAllowed: v })}
            hint={`The master switch. When off, ${TWIN.full} never listens, dictates or tests the microphone on this computer, whatever else is set.`} />
          <SwitchRow label={`Respond when I say ${TWIN.name}`} checked={wake.wakeOn} disabled={!wake.canListen || !device.micAllowed}
            onChange={wake.setWake} note={wake.live} hint={<><strong className="font-medium text-ink2">Off until you turn it on.</strong> {wake.note}</>} />
        </Rows>
      </Group>

      <Group title="Microphone">
        <Facts items={[
          { name: 'Browser permission', value: <PermissionText permission={permission} supported={micSupported()} /> },
          { name: 'On this device', value: device.micAllowed ? 'Allowed' : 'Switched off above' },
        ]} />
        {permission === 'denied' && (
          <div className="mt-3"><Notice tone="error">The microphone is blocked for this site. Click the lock (or tune) icon beside the address, set Microphone to Allow, then reload the page.</Notice></div>
        )}
        <MicTestPanel />
      </Group>
    </div>
  )
}

/** Opens the microphone for a few seconds, with the voice detector the outline uses and the sensitivity chosen. */
export function MicTestPanel() {
  const { account, device } = useOra()
  const bars = SENSITIVITY_BARS[account.sensitivity]
  const t = useMicTest({ ...bars, noiseReduction: account.noiseReduction, echoCancellation: account.echoCancellation })
  const running = t.state === 'starting' || t.state === 'listening'
  const off = !device.micAllowed

  return (
    <div className="mt-4 rounded-control border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-medium">Test your microphone</p>
          <p className="meta mt-0.5">Opens the microphone for 15 seconds and shows what it hears. Nothing is recorded.</p>
        </div>
        {running
          ? <Button variant="secondary" onClick={t.stop}><MicOff size={16} strokeWidth={1.5} aria-hidden="true" />Stop test</Button>
          : <Button onClick={() => void t.start()} disabled={off}><Mic size={16} strokeWidth={1.5} aria-hidden="true" />Test microphone</Button>}
      </div>
      {off && <p className="mt-2 text-[13px] text-ink2">Switch the microphone on for this device above to test it.</p>}

      {(running || t.state === 'done') && (
        <div className="mt-3">
          <LevelWave label="Microphone level" level={t.meter} voice={t.voice} active={running} />
          <p role="status" className="mt-2 text-[13px] leading-5 text-ink2">
            {t.state === 'starting' ? 'Waiting for the microphone. If your browser asks, choose Allow.'
              : t.state === 'listening' ? (t.voice ? <span className="text-accent">Hearing a voice. The outline would wave now.</span> : `Say something. ${t.left} s left.`)
                : t.verdict === 'voice' ? <span className="text-accent">Your microphone works and {TWIN.full} can tell your voice from the room.</span>
                  : t.verdict === 'sound-only' ? 'It hears sound, but never clearly a voice. Speak closer to the microphone, or set Hearing to “Quieter voices” in Personalize Voice.'
                    : t.verdict === 'silent' ? 'It heard nothing. Check that the right microphone is the system default and is not muted.'
                      : null}
          </p>
        </div>
      )}
      {t.error && <div className="mt-3"><Notice tone="error">{t.error}</Notice></div>}
    </div>
  )
}
