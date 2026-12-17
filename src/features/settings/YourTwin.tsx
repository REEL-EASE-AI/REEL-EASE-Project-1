import { useAuth } from '../../app/AuthProvider'
import { Switch } from '../../components/ui/Switch'
import { TWIN, TwinAvatar } from '../ai-assistant/twin'
import { useWakeHeard, useWakeOn, useWakeStatus, wakeSupported } from '../ai-assistant/wake'

/**
 * "Your Twin": the assistant, ORA. Its name and picture are fixed, so they are only shown here, not edited. What can be
 * chosen is whether it answers when called by name.
 */
export function YourTwin() {
  const { user } = useAuth()

  // Answering to its name is a choice made on each device: it uses the microphone.
  const [wakeOn, setWake] = useWakeOn(user?.id)
  const wakeStatus = useWakeStatus()
  const wakeHeard = useWakeHeard()
  const canListen = wakeSupported()

  // What it is doing right now, said plainly, so a silent failure cannot hide behind a switch that is on.
  const wakeLive = !wakeOn || !canListen ? null
    : wakeStatus === 'starting' ? 'Waiting for the microphone. If your browser asks, choose Allow.'
      : wakeStatus === 'listening' ? (wakeHeard ? `Listening. It just heard: “${wakeHeard}”` : `Listening. Say ${TWIN.name}.`)
        : wakeStatus === 'paused' ? 'Paused while the chat is open or this tab is in the background.'
          : null
  const wakeNote = !canListen ? 'This browser cannot listen for speech. Chrome or Edge can.'
    : wakeStatus === 'blocked' && !wakeOn ? 'The microphone is blocked. Allow it for this site in your browser, then turn this on again.'
      : wakeStatus === 'trouble' && wakeOn ? 'Listening stopped after errors. Turn this off and on again.'
        : "Listens only while TaskFlow is open, using your browser's speech recognition. Saying the name only brings out its ring; the chat opens when you press the button."

  return (
    <section aria-label="Your Twin" className="card p-5 sm:p-6">
      <h2 className="text-[15px] font-semibold">Your Twin</h2>

      {/* Two halves: the picture on one, the name on the other. */}
      <div className="mt-4 grid items-center gap-6 sm:grid-cols-2 sm:gap-8">
        <div className="flex justify-center">
          <span className="relative shrink-0 rounded-full ring-[6px] ring-raised"><TwinAvatar size={200} /></span>
        </div>
        <dl className="min-w-0 text-center sm:text-left">
          <dt className="label">Name</dt>
          <dd className="mt-1 text-[28px] font-semibold leading-9 tracking-wide">{TWIN.name}</dd>
        </dl>
      </div>

      <div className="mt-6 flex items-start justify-between gap-4 border-t border-line pt-5">
        <div className="min-w-0">
          <p className="text-[14px]">Respond when I say its name</p>
          {wakeLive && <p role="status" className="mt-0.5 break-words text-[13px] text-accent">{wakeLive}</p>}
          <p className="meta mt-0.5">{wakeNote}</p>
        </div>
        <Switch label={`Respond when I say ${TWIN.name}`} checked={wakeOn} disabled={!canListen} onChange={setWake} />
      </div>
    </section>
  )
}
