import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlarmClock, ArrowDown, ArrowUp, CalendarDays, CalendarRange, History, ListOrdered, Mic, Plus, Square, Volume2, X } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Notice } from '../../components/ui/Notice'
import { backend, ServiceError } from '../../services'
import type { AiAction, ChatMessage } from '../../types'
import { ProposalCard } from './ProposalCard'
import { TWIN, TwinAvatar } from './twin'
import { RecordingBar } from './RecordingBar'
import { formatDay, formatTime } from '../../lib/dates'
import { cn } from '../../lib/cn'
import { useTheme } from '../../hooks/useTheme'
import type { UiAction } from '../../../supabase/functions/_shared/brain'
import { recognizerCtor, type Recognizer } from '../../lib/speech'
import { recognitionLang, spokenLang, useOraAccount, useOraDevice } from '../ora/oraSettings'
import { processDictation } from '../ora/dictation'
import { canSpeak, playCue, speak, stopSpeaking, useSpeaking } from '../ora/voice'
import { CHAT_CLEARED, archiveChat, loadChat, saveChat } from './chatMemory'

const SUGGESTIONS = [
  { text: 'What do I have today?', icon: CalendarDays },
  { text: 'Which tasks are overdue?', icon: AlarmClock },
  { text: 'What should I work on first?', icon: ListOrdered },
  { text: 'Help me plan my week', icon: CalendarRange },
]

/**
 * The signed-in chat. It stays mounted while the panel is closed so a conversation (and a reply that
 * is still on its way) is never lost when you close the bubble or move between pages.
 *
 * ORA's settings (Settings, ORA) shape it here: the language dictation listens in and how it is written down, whether replies are
 * spoken, where the conversation is kept and when it ends, and
 * whether ORA is paused. Nothing is applied until you approve it, and whether it may be (it may not while ORA is paused) is decided by the server, or in demo mode by the helper, not by this panel.
 */
/** How long the chat waits for an answer before saying so. Not a setting. */
const ANSWER_WAIT_SECONDS = 60

export function ChatPanel({ open, onClose, pendingPrompt, clearPrompt, voice, clearVoice }: {
  open: boolean
  onClose: () => void
  pendingPrompt: string | null
  clearPrompt: () => void
  /** Something the person said aloud after calling ORA by name. It is answered here, out loud, even while the chat is closed. */
  voice?: { text: string; n: number } | null
  clearVoice?: () => void
}) {
  const { user } = useAuth()
  const store = useStore()
  const account = useOraAccount()
  const [device] = useOraDevice()
  const speaking = useSpeaking()
  const twin = TWIN
  const nav = useNavigate()
  const { setTheme } = useTheme()
  const assistant = useMemo(() => backend.assistant(user!.id), [user])
  // In demo mode whether a model answers is only known by asking this computer, so the note under the box waits for that.
  const [engine, setEngine] = useState(assistant.kind)
  useEffect(() => {
    let live = true
    void assistant.detect?.().then((k) => { if (live) setEngine(k) }, () => {})
    return () => { live = false }
  }, [assistant, open])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [hydrated, setHydrated] = useState(false)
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
  const lang = recognitionLang(account)

  // The latest settings, for code that runs later (a reply that arrives after the person changed something).
  const live = useRef({ account, device, messages })
  live.current = { account, device, messages }
  const lastActive = useRef(Date.now())

  const toBottom = (smooth = false) => {
    const s = scroller.current
    if (s) s.scrollTo({ top: s.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }

  // Bring back the saved conversation once the settings that say where it is kept have loaded (until then, the default place
  // would be looked in, and a conversation kept on this device would seem to be missing). Nothing is saved before this.
  useEffect(() => {
    if (hydrated || store.loading) return
    setMessages((cur) => (cur.length ? cur : loadChat(user!.id, account.chatKeep, account.chatEndsMin)))
    setHydrated(true)
  }, [hydrated, store.loading, user, account.chatKeep, account.chatEndsMin])

  // Keep it where the settings say, and nowhere else. Anything happening in the conversation counts as it being used.
  useEffect(() => {
    lastActive.current = Date.now()
    if (!hydrated) return
    saveChat(user!.id, account.chatKeep, messages)
    toBottom()
  }, [messages, user, open, hydrated, account.chatKeep])

  // A conversation nobody has touched for the chosen time ends and moves to the history (never while the panel is open in front of someone).
  useEffect(() => {
    if (!account.chatEndsMin) return
    const id = window.setInterval(() => {
      if (open || thinking) return
      if (Date.now() - lastActive.current <= account.chatEndsMin * 60_000) return
      const { messages: ended, account: a } = live.current
      if (!ended.length) return
      archiveChat(user!.id, a.chatKeep, ended) // it is over, not lost: it moves to the history
      setMessages([])
    }, 15_000)
    return () => window.clearInterval(id)
  }, [account.chatEndsMin, open, thinking, user])

  // Cleared from Settings.
  useEffect(() => {
    const clear = () => { setMessages([]); setInput(''); setError(null) }
    window.addEventListener(CHAT_CLEARED, clear)
    return () => window.removeEventListener(CHAT_CLEARED, clear)
  }, [])

  useEffect(() => () => { cancelled.current = true; recognizer.current?.abort() }, [])

  // Escape stops speech, wherever the focus is.
  useEffect(() => {
    if (!speaking) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') stopSpeaking() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [speaking])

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

  /** Opening a page, or switching light and dark, when the assistant did that for the person. Only pages of this app are ever opened. */
  const runUi = (actions: UiAction[] | undefined) => {
    for (const a of actions ?? []) {
      if (a.type === 'theme') setTheme(a.value)
      else if (a.type === 'navigate' && a.to.startsWith('/app')) {
        nav(a.to)
        if (!window.matchMedia('(min-width: 640px)').matches) onClose() // on a phone the chat covers the page it just opened
      }
    }
  }

  /** What is said aloud and played when a reply arrives, as this person's settings say. */
  const announce = (res: { reply: string; proposals: AiAction[] }) => {
    const { device: d, account: a } = live.current
    const waiting = res.proposals.filter((p) => p.status === 'proposed').length
    if (d.soundEffects) playCue('done', d.volume)
    const said: string[] = []
    if (d.readAloud) said.push(res.reply)
    if (d.spokenUpdates && waiting) said.push(`${waiting === 1 ? 'A change is' : `${waiting} changes are`} waiting for your approval.`)
    if (said.length) speak(said.join(' '), d, spokenLang(a))
  }

  /** The answer to something said aloud: spoken in full, as the person's own volume and voice settings say, whatever the "read replies aloud" switch is. */
  const speakReply = (res: { reply: string; proposals: AiAction[] }) => {
    const { device: d, account: a } = live.current
    const waiting = res.proposals.filter((p) => p.status === 'proposed').length
    if (d.soundEffects) playCue('done', d.volume)
    const said = [res.reply]
    if (waiting) said.push(`${waiting === 1 ? 'A change is' : `${waiting} changes are`} waiting for your approval. Open the chat to approve it.`)
    speak(said.join(' '), d, spokenLang(a))
  }

  const send = async (text: string, aloud = false) => {
    const t = text.trim()
    if (!t || thinking) return
    stopSpeaking()
    const next: ChatMessage[] = [...messages, { id: crypto.randomUUID(), role: 'user', content: t }]
    setMessages(next)
    setInput('')
    setError(null)
    setThinking(true)
    const wait = ANSWER_WAIT_SECONDS
    let late = false
    // Stop waiting after a minute. The request itself cannot be called back, so a late answer is still shown if it comes:
    // anything it proposed is real and would otherwise be waiting with nothing in the chat to show it.
    const timer = window.setTimeout(() => {
      late = true
      setThinking(false)
      setError(`${twin.full} has not answered in ${wait} seconds. If it answers late, the answer will still appear here.`)
      if (live.current.device.soundEffects) playCue('problem', live.current.device.volume)
    }, wait * 1000)
    try {
      const res = await assistant.send(next, store)
      setEngine(assistant.kind)
      runUi(res.ui)
      window.clearTimeout(timer)
      setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'assistant', content: res.reply, proposals: res.proposals }])
      if (late) setError(null)
      if (res.proposals.length) void store.refresh()
      if (aloud) speakReply(res)
      else announce(res)
    } catch (e) {
      window.clearTimeout(timer)
      if (late) return // already told them
      setError(e instanceof Error ? e.message : 'The assistant could not answer')
      if (live.current.device.soundEffects) playCue('problem', live.current.device.volume)
      if (aloud || live.current.device.spokenUpdates) speak('Something went wrong. Please try again.', live.current.device, spokenLang(live.current.account))
    } finally {
      if (!late) setThinking(false)
    }
  }

  // Something said aloud after calling ORA by name is answered as soon as the last answer is done and the conversation is back.
  useEffect(() => {
    if (!voice || thinking || !hydrated) return
    clearVoice?.()
    void send(voice.text, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice, thinking, hydrated])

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
    lastActive.current = Date.now()
    try {
      // Applied only after the database confirms; the card flips to "Saved" from the returned record.
      const updated = approve ? await assistant.apply(a.id, store) : await assistant.reject(a.id)
      patchAction(updated)
      await store.refresh()
      if (approve) {
        const line = `Saved. ${a.summary}.`
        setMessages((ms) => [...ms, { id: crypto.randomUUID(), role: 'assistant', content: line }])
        const { device: d, account: acc } = live.current
        if (d.soundEffects) playCue('done', d.volume)
        if (d.spokenConfirmations) speak(line, d, spokenLang(acc))
      }
    } catch (e) {
      // Show what the server says really happened to it (expired, failed). With nothing to show, the card is left as it was and
      // the data is read again, rather than claiming a result that is not known.
      if (e instanceof ServiceError && e.action) patchAction(e.action)
      setError(e instanceof Error ? e.message : 'Could not apply the change')
      void store.refresh()
      const { device: d, account: acc } = live.current
      if (d.soundEffects) playCue('problem', d.volume)
      if (d.spokenUpdates) speak('That change could not be saved.', d, spokenLang(acc))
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
    if (messages.length) archiveChat(user!.id, account.chatKeep, messages) // the one being left goes to the history
    setMessages([])
    setInput('')
    setError(null)
    field.current?.focus()
  }

  const startDictation = () => {
    const Ctor = recognizerCtor()
    if (!Ctor || !device.micAllowed) return
    stopSpeaking()
    const r = new Ctor()
    r.lang = lang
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
      const said = processDictation(heard.current, { ...live.current.account, lang })
      heard.current = ''
      if (!cancelled.current && said) setInput((cur) => (cur ? `${cur} ${said}` : said))
      if (!cancelled.current) window.setTimeout(() => field.current?.focus(), 0)
    }
    recognizer.current = r
    setError(null)
    setListening(true)
    if (device.soundEffects) playCue('start', device.volume)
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
  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant')
  const waiting = store.actions.some((a) => a.status === 'proposed')
  // What it is doing right now, in one phrase, so it is never unclear whether it is listening, thinking or speaking.
  const status = speaking ? 'Speaking' : listening ? 'Listening' : thinking ? 'Thinking' : waiting ? 'Needs your approval' : 'Your personal assistant'

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
        <TwinAvatar size={36} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-5">{twin.full}</h2>
          <p className={cn('meta truncate', waiting && 'text-ink2')} data-testid="chat-status">{status}</p>
        </div>
        {speaking ? (
          <button onClick={stopSpeaking} aria-label="Stop speaking" title="Stop speaking (Esc)" className={iconBtn}><Square size={16} strokeWidth={1.5} /></button>
        ) : lastReply && canSpeak() ? (
          <button onClick={() => speak(lastReply.content, device, spokenLang(account))} aria-label="Repeat last reply" title="Repeat last reply" className={iconBtn}><Volume2 size={18} strokeWidth={1.5} /></button>
        ) : null}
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
                    className="flex h-11 w-full items-center gap-3 rounded-control px-3 text-left text-[14px] text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink disabled:opacity-50">
                    <Icon size={16} strokeWidth={1.5} className="shrink-0 text-ink3" aria-hidden="true" />{text}
                  </button>
                </li>
              ))}
            </ul>
            <p className="meta mt-5 px-3 leading-5">
              I am an assistant for your tasks, not a copy of you. I answer from your own data and change nothing without your say-so.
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
                      <ProposalCard key={a.id} action={a} busy={busyId === a.id}
                        schedule={store.schedule} tasks={store.tasks}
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
          <label htmlFor="chat-input" className="sr-only">Message {twin.name}</label>
          <input ref={field} id="chat-input" value={input}
            onChange={(e) => { setInput(e.target.value); if (speaking) stopSpeaking() }}
            placeholder={`Ask ${twin.full}`} autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink3" />
          {canDictate && (
            <button type="button" onClick={startDictation} aria-label="Dictate" disabled={!device.micAllowed}
              title={!device.micAllowed ? 'The microphone is switched off for this device (Settings, ORA)' : undefined}
              className={cn(round, 'text-ink2 hover:bg-card hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent')}>
              <Mic size={17} strokeWidth={1.5} />
            </button>
          )}
          <button type="submit" aria-label="Send" disabled={thinking || !input.trim()}
            className={cn(round, 'bg-accent text-white hover:bg-accent-hover disabled:bg-accent/35')}>
            <ArrowUp size={17} strokeWidth={1.75} />
          </button>
        </form>
        )}
        {engine === 'basic' && (
          <p className="meta mt-2 px-2 text-center leading-4">Basic helper, not an AI model. Add a model key for full assistance (see the README).</p>
        )}
      </div>

      {showActivity && (
        <Dialog title="Assistant activity" onClose={() => setShowActivity(false)} footer={
          <>
            <Link to="/app/settings/ora/activity" onClick={() => { setShowActivity(false); onClose() }}
              className="mr-auto inline-flex h-10 items-center rounded-control px-3 text-[14px] text-accent hover:underline">All activity</Link>
            <Button variant="secondary" onClick={() => setShowActivity(false)}>Close</Button>
          </>
        }>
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
