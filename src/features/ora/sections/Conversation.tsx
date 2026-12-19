import { Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '../../../app/AuthProvider'
import { Button } from '../../../components/ui/Button'
import { ConfirmDialog } from '../../../components/ui/Dialog'
import { cn } from '../../../lib/cn'
import type { ChatMessage } from '../../../types'
import { CHAT_CLEARED, CHAT_IDLE_MINUTES, CHAT_SAVED, chatTitle, clearChat, deleteChat, loadChat, loadHistory } from '../../ai-assistant/chatMemory'
import { TWIN } from '../../ai-assistant/twin'
import { Group, Row, Rows, SwitchRow, useOra } from '../ui'
import { useEngine } from '../hooks'
import { factId } from '../oraSettings'

interface Entry { id: string; title: string; messages: ChatMessage[] }

/**
 * The conversations the person has had with ORA, one line each, newest first, named by what was asked first. Opening one shows
 * what was said, and each can be deleted. Below the list, the person can clear the whole history if they wish.
 */
export function Conversation() {
  const { user } = useAuth()
  const { account } = useOra()
  const [entries, setEntries] = useState<Entry[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [asking, setAsking] = useState<Entry | null>(null)
  const [clearing, setClearing] = useState(false)
  const [cleared, setCleared] = useState(false)

  useEffect(() => {
    const read = () => {
      if (!user) return setEntries([])
      const current = loadChat(user.id, account.chatKeep, CHAT_IDLE_MINUTES) // first: it may have just ended, and so be in the history
      const past = loadHistory(user.id, account.chatKeep)
      const now: Entry[] = current.length ? [{ id: current[0]!.id, title: chatTitle(current), messages: current }] : []
      setEntries([...now, ...past.filter((p) => p.id !== now[0]?.id).map((p) => ({ id: p.id, title: chatTitle(p.messages), messages: p.messages }))])
    }
    read()
    // Follows the open chat: a message sent, a new chat started, or everything cleared, while this page is showing.
    window.addEventListener(CHAT_SAVED, read)
    window.addEventListener(CHAT_CLEARED, read)
    return () => { window.removeEventListener(CHAT_SAVED, read); window.removeEventListener(CHAT_CLEARED, read) }
  }, [user, account.chatKeep])

  return (
    <div className="grid gap-6">
    <Group label="History">
      {entries.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-ink2">No conversation kept yet.</p>
      ) : (
        <ul aria-label={`Your conversations with ${TWIN.full}`} className="-mx-2 grid gap-0.5">
          {entries.map((e) => {
            const shown = open === e.id
            return (
              <li key={e.id} className="group">
                <div className={cn('flex items-center rounded-lg hover:bg-raised', shown && 'bg-raised')}>
                  <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : e.id)}
                    className="min-w-0 flex-1 truncate rounded-lg px-3 py-2.5 text-left text-[14px]">
                    {e.title}
                  </button>
                  <button type="button" aria-label={`Delete conversation: ${e.title}`} onClick={() => setAsking(e)}
                    className="mr-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink3 hover:text-danger focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                    <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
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
      {asking && (
        <ConfirmDialog title="Delete this conversation?" confirmLabel="Delete conversation" onClose={() => setAsking(null)}
          onConfirm={() => {
            if (user) deleteChat(user.id, account.chatKeep, asking.id)
            if (open === asking.id) setOpen(null)
            setAsking(null)
          }}
          body={<p>“{asking.title}” will be deleted for good. Your other conversations, tasks, schedule and what it knows about you are not touched.</p>} />
      )}
    </Group>

    <Notes />

    <Group title="Clear history">
      <Rows>
        <Row label="Delete all conversations" hint={`${entries.length} ${entries.length === 1 ? 'conversation' : 'conversations'} kept`}>
          <div className="flex items-center gap-3">
            {cleared && entries.length === 0 && <span role="status" className="text-[13px] text-accent">History cleared</span>}
            <Button variant="dangerText" disabled={entries.length === 0} onClick={() => setClearing(true)}>Clear history</Button>
          </div>
        </Row>
      </Rows>
    </Group>
    {clearing && (
      <ConfirmDialog title="Clear all history?" confirmLabel="Yes, clear it" onClose={() => setClearing(false)}
        onConfirm={() => {
          if (user) clearChat(user.id) // also empties the chat window if it is open
          setOpen(null)
          setCleared(true)
          setClearing(false)
        }}
        body={<p>This permanently deletes every conversation you have had with {TWIN.full}, and empties the chat window. Your tasks, schedule, activity log and what it knows about you are not touched.</p>} />
    )}
    </div>
  )
}

/**
 * What it has learned about the person: short notes, each of which can be deleted, and the one switch that stops it learning. Nothing is
 * kept that is not listed here. They are sent to the AI model with each message while learning is on, and not at all while it is off.
 */
const CARD = 'section[aria-label="What Taskflo AI (ORA) knows about you"]'
const cardSwitch = () => document.querySelector<HTMLElement>(`${CARD} [role="switch"]`)

/** The button that is about to disappear gives its focus to the next note's button (the one before it if it was the last), or to the switch when no note is left. */
function keepFocus(from: HTMLElement) {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`${CARD} ul button`))
  const at = all.indexOf(from)
  ;(all[at + 1] ?? all[at - 1] ?? cardSwitch())?.focus()
}

function Notes() {
  const { account, save } = useOra()
  const engine = useEngine()
  const [kind, setKind] = useState(engine?.kind ?? 'basic')
  const [forgetting, setForgetting] = useState(false)
  // In demo mode whether a model answers is only known by asking this computer.
  useEffect(() => {
    let on = true
    void engine?.detect?.().then((k) => { if (on) setKind(k) }, () => {})
    return () => { on = false }
  }, [engine])
  const note = kind === 'basic' ? 'Nothing is learned here: no AI model is connected.' : !account.learn && account.memory.length ? 'Switched off. These notes are kept, but not used or sent.' : undefined

  return (
    <>
      <Group title={`What ${TWIN.full} knows about you`}>
        <Rows>
          <SwitchRow label="Learn about me" hint="What it learns is sent to the AI model along with your messages." checked={account.learn} onChange={(v) => void save({ learn: v })} note={note} />
        </Rows>
        {account.memory.length === 0
          ? <p className="meta mt-3">Nothing yet.</p>
          : (
            <ul aria-label="What it knows about you" className="ruled mt-3 text-[14px]">
              {account.memory.map((n) => (
                <li key={factId(n)} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 break-words">{n}</span>
                  <button type="button" aria-label={`Forget: ${n}`} onClick={(e) => { keepFocus(e.currentTarget); void save((cur) => ({ memory: cur.memory.filter((x) => factId(x) !== factId(n)) })) }}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink3 hover:bg-ink/10 hover:text-ink"><X className="x-turn" size={16} strokeWidth={1.5} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          )}
        <Rows>
          <Row label="Forget everything" center>
            <Button variant="dangerText" disabled={account.memory.length === 0} onClick={() => setForgetting(true)}>Forget everything</Button>
          </Row>
        </Rows>
      </Group>
      {forgetting && (
        <ConfirmDialog title="Forget everything?" confirmLabel="Yes, forget it all" onClose={() => setForgetting(false)}
          onConfirm={() => { void save({ memory: [] }); setForgetting(false); window.setTimeout(() => cardSwitch()?.focus(), 0) }}
          body={<p>This deletes every note {TWIN.full} has kept about you. Your conversations, tasks and schedule are not touched.</p>} />
      )}
    </>
  )
}
