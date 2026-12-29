import { useEffect, useState } from 'react'
import { ensureBackfilled, loadTaskLog, TASK_LOG_CHANGED, type TaskLog } from '../tasks/taskLog'

/** The counts of deleted tasks kept on this device, read again whenever they change (here, in another tab, or by ORA). */
export function useTaskLog(userId: string): TaskLog {
  const [log, setLog] = useState(() => loadTaskLog(userId))
  useEffect(() => {
    const read = () => setLog(loadTaskLog(userId))
    if (userId) ensureBackfilled(userId) // the deletions made before the counts were kept, read in once
    read()
    window.addEventListener(TASK_LOG_CHANGED, read)
    window.addEventListener('storage', read)
    return () => { window.removeEventListener(TASK_LOG_CHANGED, read); window.removeEventListener('storage', read) }
  }, [userId])
  return log
}
