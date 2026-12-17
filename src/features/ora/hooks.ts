import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { backend } from '../../services'
import type { AssistantService } from '../../services/types'
import { TWIN } from '../ai-assistant/twin'
import { useWakeOn, useWakeStatus, wakeSupported, type WakeStatus } from '../ai-assistant/wake'
import { useOraAccount, useOraDevice } from './oraSettings'

/** The assistant this person is talking to: the online one, or the basic helper that runs on this device. */
export function useEngine(): AssistantService | null {
  const { user } = useAuth()
  return useMemo(() => (user ? backend.assistant(user.id) : null), [user])
}

export function useOnline(): boolean {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const up = () => setOn(true)
    const down = () => setOn(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  return on
}

export interface WakeLive {
  wakeOn: boolean
  setWake(next: boolean): void
  canListen: boolean
  status: WakeStatus
  /** Why it is not listening even though the switch is on (the microphone is off for this device, or ORA is paused). */
  heldBack: 'microphone' | 'paused' | null
  /** What it is doing right now, said plainly, or null when it is not listening. */
  live: string | null
  /** The standing explanation under the switch. */
  note: string
  /** True when it is really listening for its name (or waiting for the microphone). */
  listening: boolean
}

/** What "respond when I say ORA" is doing, in words, so a silent failure cannot hide behind a switch that is on. */
export function useWakeLive(): WakeLive {
  const { user } = useAuth()
  const [wakeOn, setWake] = useWakeOn(user?.id)
  const status = useWakeStatus()
  const [device] = useOraDevice()
  const { paused } = useOraAccount()
  const canListen = wakeSupported()
  const heldBack = !device.micAllowed ? 'microphone' : paused ? 'paused' : null

  const live = !wakeOn || !canListen ? null
    : heldBack === 'microphone' ? 'Not listening: the microphone is switched off for this device (ORA settings, Voice & listening).'
      : heldBack === 'paused' ? 'Not listening: ORA is paused.'
        : status === 'starting' ? 'Waiting for the microphone. If your browser asks, choose Allow.'
          : status === 'listening' ? `Listening. Say ${TWIN.name}.`
            : status === 'paused' ? 'Paused while the chat is open or this tab is in the background.'
              : null
  const note = !canListen ? 'This browser cannot listen for speech. Chrome or Edge can.'
    : status === 'blocked' && !wakeOn ? 'The microphone is blocked. Allow it for this site in your browser, then turn this on again.'
      : status === 'trouble' && wakeOn ? 'Listening stopped after errors. Turn this off and on again.'
        : "Listens only while TaskFlow is open, using your browser's speech recognition. Nothing is recorded."
  return { wakeOn, setWake, canListen, status, heldBack, live, note, listening: wakeOn && canListen && !heldBack && status !== 'blocked' && status !== 'trouble' }
}
