import { useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { useAction } from '../../hooks/useAction'
import { backend } from '../../services'
import { stopSpeaking } from './voice'
import { useOra } from './ui'

/**
 * Emergency stop: pauses ORA (so nothing more is applied, asked of the model or listened for), silences it, and dismisses every
 * proposal still waiting, so none can be approved later by mistake. It resolves with a sentence saying exactly what happened.
 */
export function useEmergencyStop() {
  const { user } = useAuth()
  const store = useStore()
  const { save } = useOra()
  const action = useAction()
  const [report, setReport] = useState<string | null>(null)

  const run = () => action.run(async () => {
    setReport(null)
    if (!(await save({ paused: true }))) throw new Error('Could not pause ORA, so nothing was stopped. Try again')
    stopSpeaking()
    const waiting = store.actions.filter((a) => a.status === 'proposed')
    const service = backend.assistant(user!.id)
    let failed = 0
    for (const a of waiting) {
      try { await service.reject(a.id) } catch { failed += 1 }
    }
    await store.refresh()
    const dismissed = waiting.length - failed
    setReport(
      `ORA is paused.${waiting.length ? ` ${dismissed} waiting ${dismissed === 1 ? 'change was' : 'changes were'} dismissed.` : ''}` +
      (failed ? ` ${failed} could not be dismissed, but none can be applied while ORA is paused.` : ''),
    )
    return true
  })

  return { run, busy: action.busy, error: action.error, report, clear: () => { setReport(null); action.clear() } }
}
