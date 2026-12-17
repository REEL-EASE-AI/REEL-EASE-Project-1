import { useEffect, useState } from 'react'
import { useAuth } from '../../../app/AuthProvider'
import { cn } from '../../../lib/cn'
import type { ChatMessage } from '../../../types'
import { CHAT_CLEARED, CHAT_SAVED, chatTitle, loadChat, loadHistory } from '../../ai-assistant/chatMemory'
import { TWIN } from '../../ai-assistant/twin'
import { Group, useOra } from '../ui'

interface Entry { id: string; title: string; messages: ChatMessage[] }

/**
 * The conversations the person has had with ORA, one line each, newest first, named by what was asked first. Opening one shows
 * what was said. Nothing else is on this page. Where they are kept, when one ends and clearing them are in Privacy.
 */
export function Conversation() {
  const { user } = useAuth()
  const { account } = useOra()
  const [entries, setEntries] = useState<Entry[]>([])
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    const read = () => {
      if (!user) return setEntries([])
      const current = loadChat(user.id, account.chatKeep, account.chatEndsMin) // first: it may have just ended, and so be in the history
      const past = loadHistory(user.id, account.chatKeep)
      const now: Entry[] = current.length ? [{ id: current[0]!.id, title: chatTitle(current), messages: current }] : []
      setEntries([...now, ...past.filter((p) => p.id !== now[0]?.id).map((p) => ({ id: p.id, title: chatTitle(p.messages), messages: p.messages }))])
    }
    read()
    // Follows the open chat: a message sent, a new chat started, or everything cleared, while this page is showing.
    window.addEventListener(CHAT_SAVED, read)
    window.addEventListener(CHAT_CLEARED, read)
    return () => { window.removeEventListener(CHAT_SAVED, read); window.removeEventListener(CHAT_CLEARED, read) }
  }, [user, account.chatKeep, account.chatEndsMin])

  return (
    <Group label="Conversation">
      {entries.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-ink2">No conversation kept yet.</p>
      ) : (
        <ul aria-label={`Your conversations with ${TWIN.name}`} className="-mx-2 grid gap-0.5">
          {entries.map((e) => {
            const shown = open === e.id
            return (
              <li key={e.id}>
                <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : e.id)}
                  className={cn('block w-full truncate rounded-lg px-3 py-2.5 text-left text-[14px] hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent', shown && 'bg-raised')}>
                  {e.title}
                </button>
                {shown && (
                  <ol aria-label={`${e.title}: what was said`} className="space-y-5 px-3 pb-3 pt-5">
                    {e.messages.map((m) => (
                      <li key={m.id} className={cn('flex', m.role === 'user' && 'justify-end')}>
                        {m.role === 'user' ? (
                          <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] bg-raised px-4 py-2.5"><span className="sr-only">You: </span>{m.content}</p>
                        ) : (
                          <p className="whitespace-pre-wrap break-words text-[14px] leading-6"><span className="sr-only">{TWIN.name}: </span>{m.content}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Group>
  )
}
