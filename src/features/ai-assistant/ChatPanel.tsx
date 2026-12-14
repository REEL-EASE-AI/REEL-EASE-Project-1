import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { AlarmClock, ArrowDown, ArrowUp, CalendarDays, CalendarRange, History, ListOrdered, Mic, Plus, X } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Notice } from '../../components/ui/Notice'
import { backend } from '../../services'
import type { AiAction, ChatMessage } from '../../types'
import { ProposalCard } from './ProposalCard'
import { RecordingBar } from './RecordingBar'
import { formatDay, formatTime } from '../../lib/dates'
import { cn } from '../../lib/cn'

const SUGGESTIONS = [
  { text: 'What do I have today?', icon: CalendarDays },
  { text: 'Which tasks are overdue?', icon: AlarmClock },
  { text: 'What should I work on first?', icon: ListOrdered },
  { text: 'Help me plan my week', icon: CalendarRange },
]
const KEY = 'taskflow.chat'

function readChat(userId: string): ChatMessage[] {
  try {
    return JSON.parse(sessionStorage.getItem(`${KEY}.${userId}`) ?? '[]')
  } catch {
    return []
  }
}

// Browser dictation (Web Speech API). Only offered where the browser supports it.
interface Recognizer {
  lang: string
  interimResults: boolean
  continuous: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error?: string }) => void) | null
}
type RecognizerCtor = new () => Recognizer
function recognizerCtor(): RecognizerCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/**
 * The signed-in chat. It stays mounted while the panel is closed so a conversation (and a reply that
 * is still on its way) is never lost when you close the bubble or move between pages.
 */
export function ChatPanel({ open, onClose, pendingPrompt, clearPrompt }: {
  open: boolean
  onClose: () => void
  pendingPrompt: string | null
  clearPrompt: () => void
}) {
  const { user } = useAuth()
  const store = useStore()
  const assistant = useMemo(() => backend.assistant(user!.id), [user])
  const [messages, setMessages] = useState<ChatMessage[]>(() => readChat(user!.id))
  const [input, setInput] = useState('')
  const [thinking, setThinking] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showActivity, setShowActivity] = useState(false)
  const [listening, setListening] = useState(false)
  const [atBottom, setAtBottom] = useState(true)
  const scroller = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const recognizer = useRef<Recognizer | null>(null)
  const heard = useRef('')
  const cancelled = useRef(false)
  const canDictate = useMemo(() => recognizerCtor() !== null, [])
  const hasChat = messages.length > 0 || thinking

  const toBottom = (smooth = false) => {
    const s = scroller.current
    if (s) s.scrollTo({ top: s.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }

  useEffect(() => {
    sessionStorage.setItem(`${KEY}.${user!.id}`, JSON.stringify(messages.slice(-40)))
    toBottom()
  }, [messages, user, open])

  useEffect(() => () => { cancelled.current = true; recognizer.current?.abort() }, [])

  // Focus the input when the panel opens.
  useEffect(() => {
    if (open) window.setTimeout(() => field.current?.focus(), 50)
  }, [open])

  // Whether the end of the conversation is visible decides if the jump-down arrow shows.
  useEffect(() => {
    const el = end.current
    const root = scroller.current
    if (!hasChat || !el || !root) return
    const io = new IntersectionObserver(([entry]) => setAtBottom(entry.isIntersecting), { root, threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [hasChat])

  const send = async (text: string) => {
    const t = text.trim()
    if (!t || thinking) return
    const next: ChatMessage[] = [...messages, { id: crypto.randomUUID(), role: 'user', content: t }]
    setMessages(next)
    setInput('')
    setError(null)
    setThinking(true)
    try {
      const res = await assistant.send(next, store)
      setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'assistant', content: res.reply, proposals: res.proposals }])
      if (res.proposals.length) void store.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The assistant could not answer')
    } finally {
      setThinking(false)
    }
  }

  // A prompt handed over from elsewhere in the app is sent once, when the panel is open.
  useEffect(() => {
    if (!open || !pendingPrompt) return
    const p = pendingPrompt
    clearPrompt()
    void send(p)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pendingPrompt])

  const patchAction = (updated: AiAction) =>
    setMessages((ms) => ms.map((m) => ({ ...m, proposals: m.proposals?.map((p) => (p.id === updated.id ? updated : p)) })))

  const resolve = async (a: AiAction, approve: boolean) => {
    setBusyId(a.id)
    setError(null)
    try {
      // Applied only after the database confirms; the card flips to "Saved" from the returned record.
      const updated = approve ? await assistant.apply(a.id, store) : await assistant.reject(a.id)
      patchAction(updated)
      await store.refresh()
      if (approve) setMessages((ms) => [...ms, { id: crypto.randomUUID(), role: 'assistant', content: `Saved. ${a.summary}.` }])
    } catch (e) {
      patchAction({ ...a, status: 'failed', error: e instanceof Error ? e.message : 'Failed' })
      setError(e instanceof Error ? e.message : 'Could not apply the change')
    } finally {
      setBusyId(null)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void send(input)
  }

  const newChat = () => {
    cancelDictation()
    setMessages([])
    setInput('')
    setError(null)
    field.current?.focus()
  }

  const startDictation = () => {
    const Ctor = recognizerCtor()
    if (!Ctor) return
    const r = new Ctor()
    r.lang = navigator.language || 'en-US'
    r.interimResults = false
    r.continuous = true // keep listening until the user presses stop
    heard.current = ''
    cancelled.current = false
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) heard.current += ` ${e.results[i][0]?.transcript ?? ''}`
      }
    }
    r.onerror = (e) => {
      // No speech and a deliberate cancel are not failures.
      if (e.error !== 'no-speech' && e.error !== 'aborted') setError('Could not use the microphone. Check that this site is allowed to use it')
    }
    r.onend = () => {
      setListening(false)
      const said = heard.current.trim()
      heard.current = ''
      if (!cancelled.current && said) setInput((cur) => (cur ? `${cur} ${said}` : said))
      if (!cancelled.current) window.setTimeout(() => field.current?.focus(), 0)
    }
    recognizer.current = r
    setError(null)
    setListening(true)
    try { r.start() } catch { setListening(false) }
  }

  /** Stop listening and put what was said in the message box (it is not sent). */
  const finishDictation = () => {
    setListening(false)
    recognizer.current?.stop()
  }

  /** Stop listening and throw away what was said. */
  const cancelDictation = () => {
    cancelled.current = true
    setListening(false)
    recognizer.current?.abort()
  }

  const history = store.actions.filter((a) => a.status !== 'proposed').slice(0, 10)
  const round = 'grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors duration-150 ease-calm'
  const iconBtn = 'grid h-9 w-9 place-items-center rounded-full text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink'

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-semibold text-white">AI</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-5">TaskFlow AI</h2>
          <p className="meta truncate">Your personal assistant</p>
        </div>
        <button onClick={newChat} aria-label="New chat" title="New chat" className={iconBtn}><Plus size={18} strokeWidth={1.5} /></button>
        <button onClick={() => setShowActivity(true)} aria-label="Assistant activity" title="Activity" className={iconBtn}><History size={18} strokeWidth={1.5} /></button>
        <button onClick={onClose} aria-label="Close chat" title="Close" className={iconBtn}><X size={18} strokeWidth={1.5} /></button>
      </header>

      <div ref={scroller} className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pt-4">
        {!hasChat ? (
          <div className="flex min-h-full flex-col justify-center pb-6">
            <h3 className="text-center text-[22px] font-medium leading-8">Ready when you are</h3>
            <ul className="mt-5" aria-label="Suggestions">
              {SUGGESTIONS.map(({ text, icon: Icon }) => (
                <li key={text}>
                  <button onClick={() => void send(text)}
                    className="flex h-11 w-full items-center gap-3 rounded-control px-3 text-left text-[14px] text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">
                    <Icon size={16} strokeWidth={1.5} className="shrink-0 text-ink3" aria-hidden="true" />{text}
                  </button>
                </li>
              ))}
            </ul>
            <p className="meta mt-5 px-3 leading-5">
              I am an assistant for your tasks, not a copy of you. I answer from your own data and change nothing until you approve it.
            </p>
          </div>
        ) : (
          <div className="space-y-5 pb-4" role="log" aria-live="polite" aria-label="Conversation">
            {messages.map((m) => (
              <div key={m.id} className={cn('flex', m.role === 'user' && 'justify-end')}>
                {m.role === 'user' ? (
                  <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] bg-raised px-4 py-2.5">{m.content}</p>
                ) : (
                  <div className="w-full space-y-3">
                    <p className="whitespace-pre-wrap break-words text-[14px] leading-6">{m.content}</p>
                    {m.proposals?.map((a) => (
                      <ProposalCard key={a.id} action={a} busy={busyId === a.id} schedule={store.schedule} tasks={store.tasks}
                        onApprove={() => void resolve(a, true)} onReject={() => void resolve(a, false)} />
                    ))}
                  </div>
                )}
              </div>
            ))}
            {thinking && <p className="meta" role="status">Thinking</p>}
            {error && <Notice tone="error">{error}</Notice>}
            <div ref={end} className="h-px" />
          </div>
        )}
        {!hasChat && error && <div className="pb-4"><Notice tone="error">{error}</Notice></div>}
      </div>

      <div className="relative shrink-0 px-4 pb-4 pt-2">
        {hasChat && !atBottom && (
          <button onClick={() => toBottom(true)} aria-label="Scroll to latest message" title="Scroll to latest message"
            className="absolute -top-10 left-1/2 grid h-9 w-9 -translate-x-1/2 animate-rise place-items-center rounded-full border border-line bg-card text-ink shadow-float transition-colors duration-150 ease-calm hover:bg-raised">
            <ArrowDown size={16} strokeWidth={1.75} />
          </button>
        )}
        {listening ? (
          <RecordingBar onCancel={cancelDictation} onStop={finishDictation} />
        ) : (
        <form onSubmit={submit} className="flex h-12 items-center gap-1 rounded-full border border-line bg-raised pl-4 pr-1.5 transition-shadow duration-150 ease-calm focus-within:ring-2 focus-within:ring-accent/40">
          <label htmlFor="chat-input" className="sr-only">Message TaskFlow AI</label>
          <input ref={field} id="chat-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask TaskFlow AI" autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink3" />
          {canDictate && (
            <button type="button" onClick={startDictation} aria-label="Dictate"
              className={cn(round, 'text-ink2 hover:bg-card hover:text-ink')}>
              <Mic size={17} strokeWidth={1.5} />
            </button>
          )}
          <button type="submit" aria-label="Send" disabled={thinking || !input.trim()}
            className={cn(round, 'bg-accent text-white hover:bg-accent-hover disabled:bg-accent/35')}>
            <ArrowUp size={17} strokeWidth={1.75} />
          </button>
        </form>
        )}
        {assistant.kind === 'basic' && (
          <p className="meta mt-2 px-2 text-center leading-4">Basic helper, not an AI model. Connect Supabase and a model key for full assistance (see the README).</p>
        )}
      </div>

      {showActivity && (
        <Dialog title="Assistant activity" onClose={() => setShowActivity(false)} footer={<Button variant="secondary" onClick={() => setShowActivity(false)}>Close</Button>}>
          {history.length === 0 ? (
            <p className="text-ink2">Changes the assistant proposes or makes will be listed here.</p>
          ) : (
            <ul className="ruled max-h-[50vh] overflow-y-auto">
              {history.map((a) => (
                <li key={a.id} className="py-2.5">
                  <p className="text-[14px] leading-5">{a.summary}</p>
                  <p className="meta mt-0.5">{a.status} · {formatDay(a.created_at)} {formatTime(a.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
        </Dialog>
      )}
    </>
  )
}
