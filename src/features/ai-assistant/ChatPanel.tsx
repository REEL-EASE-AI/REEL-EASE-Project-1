import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlarmClock, ArrowDown, ArrowUp, CalendarDays, CalendarRange, History, ListOrdered, Mic, Plus, Square, Volume2, X } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Dialog } from '../../components/ui/Dialog'
import { Notice } from '../../components/ui/Notice'
import { backend } from '../../services'
import type { AiAction, ChatMessage } from '../../types'
import { ChangeCard } from './ChangeCard'
import { UNDO_WINDOW_MS, carryOut, undoChange, type Made, type Undoable } from './changes'
import { asksToUndo } from './undoIntent'
import { TWIN, TwinAvatar } from './twin'
import { RecordingBar } from './RecordingBar'
import { formatDay, formatTime } from '../../lib/dates'
import { cn } from '../../lib/cn'
import { useTheme } from '../../hooks/useTheme'
import type { UiAction } from '../../../supabase/functions/_shared/brain'
import { firstName } from '../../../supabase/functions/_shared/ora'
import { recognizerCtor, type Recognizer } from '../../lib/speech'
import { recognitionLang, spokenLang, useOraAccount, useOraDevice } from '../ora/oraSettings'
import { processDictation } from '../ora/dictation'
import { canSpeak, playCue, speak, stopSpeaking, useSpeaking } from '../ora/voice'
import { CHAT_CLEARED, CHAT_IDLE_CHECK_MS, CHAT_IDLE_MINUTES, archiveChat, chatTitle, deleteChat, loadChat, loadHistory, saveChat, type PastChat } from './chatMemory'
import { deletedBetween, forgetDeleted, recordDeleted } from '../tasks/taskHistory'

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
 * whether ORA is paused. What ORA is asked to change is changed right away, and the person can undo it for 30 seconds (changes.ts).
 * Whether it may change anything (it may not while ORA is paused) is decided by the server, or in demo mode by the helper, not by this panel.
 */
/** One reply's changes, and the message that shows them, so the cards can be marked as undone. */
type Kept = Undoable & { messageId: string; undone: boolean }

/** How long the chat waits for an answer before saying so. Not a setting. */
const ANSWER_WAIT_SECONDS = 10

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
  const data = useMemo(() => backend.data(user!.id), [user])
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
  // What ORA changed in this conversation and what it takes to put it back, newest last. Nothing on screen shows it: the person takes a
  // change back by saying "undo" within 30 seconds (see takeBack). It is not kept past a reload.
  const kept = useRef<Kept[]>([])
  const [error, setError] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [listening, setListening] = useState(false)
  const [atBottom, setAtBottom] = useState(true)
  const scroller = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const recognizer = useRef<Recognizer | null>(null)
  const heard = useRef('')
  const cancelled = useRef(false)
  /** Set when dictation was ended with Send: what was said goes straight to the assistant instead of into the message box. */
  const sendAfter = useRef(false)
  const canDictate = useMemo(() => recognizerCtor() !== null, [])
  const hasChat = messages.length > 0 || thinking
  const lang = recognitionLang(account)

  // The latest settings, for code that runs later (a reply that arrives after the person changed something).
  const live = useRef({ account, device, messages, input, thinking, listening, speaking })
  live.current = { account, device, messages, input, thinking, listening, speaking }
  const lastActive = useRef(Date.now())

  const toBottom = (smooth = false) => {
    const s = scroller.current
    if (s) s.scrollTo({ top: s.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }

  // Bring back the saved conversation once the settings that say where it is kept have loaded (until then, the default place
  // would be looked in, and a conversation kept on this device would seem to be missing). Nothing is saved before this.
  useEffect(() => {
    if (hydrated || store.loading) return
    setMessages((cur) => (cur.length ? cur : loadChat(user!.id, account.chatKeep, CHAT_IDLE_MINUTES)))
    setHydrated(true)
  }, [hydrated, store.loading, user, account.chatKeep])

  // Keep it where the settings say, and nowhere else. Anything happening in the conversation counts as it being used.
  useEffect(() => {
    lastActive.current = Date.now()
    if (!hydrated) return
    saveChat(user!.id, account.chatKeep, messages)
    toBottom()
  }, [messages, user, open, hydrated, account.chatKeep])

  // Typing, talking, listening and being answered all count as using it, as well as the messages themselves.
  useEffect(() => { lastActive.current = Date.now() }, [input, listening, thinking, speaking, showHistory])

  // A conversation nobody has used for 3 minutes is over, even with the chat open: it moves to the history and the chat starts afresh.
  // Not while it is busy (waiting for an answer, listening, or reading one aloud).
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = live.current
      if (now.thinking || now.listening || now.speaking) return
      if (Date.now() - lastActive.current <= CHAT_IDLE_MINUTES * 60_000) return
      if (!now.messages.length) return
      archiveChat(user!.id, now.account.chatKeep, now.messages) // it is over, not lost: it moves to the history
      kept.current = [] // what was changed in it can no longer be taken back from here
      setMessages([])
      setError(null)
    }, CHAT_IDLE_CHECK_MS)
    return () => window.clearInterval(id)
  }, [user])

  // Cleared from Settings.
  useEffect(() => {
    const clear = () => { kept.current = []; setMessages([]); setInput(''); setError(null) }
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

  /** What is played, and (for what was said by voice) said aloud, when a reply arrives, as this person's settings say. */
  const announce = (res: { reply: string; proposals: AiAction[] }, voiceToo: boolean) => {
    const { device: d, account: a } = live.current
    const done = res.proposals.filter((p) => p.status === 'applied')
    const failed = res.proposals.some((p) => p.status === 'failed')
    if (d.soundEffects) playCue(failed ? 'problem' : 'done', d.volume)
    if (!voiceToo) return // something typed is answered in text only, whatever the voice switches say
    const said: string[] = []
    if (d.readAloud) said.push(res.reply)
    // The reply already says what was done when it is read out; the short confirmation is for when it is not.
    else if (d.spokenConfirmations && done.length) said.push(done.length === 1 ? `Done. ${done[0].summary}.` : `Done. ${done.length} changes made.`)
    if (d.spokenUpdates && failed && !d.readAloud) said.push('That change could not be saved.')
    if (said.length) speak(said.join(' '), d, spokenLang(a))
  }

  /** The answer to something said aloud: spoken in full, as the person's own volume and voice settings say, whatever the "read replies aloud" switch is. */
  const speakReply = (res: { reply: string; proposals: AiAction[] }) => {
    const { device: d, account: a } = live.current
    const failed = res.proposals.some((p) => p.status === 'failed')
    if (d.soundEffects) playCue(failed ? 'problem' : 'done', d.volume)
    const said = [res.reply]
    // They may be away from the screen, so they are told how long the chance to undo lasts.
    if (res.proposals.some((p) => p.status === 'applied')) said.push(`Say undo within ${UNDO_WINDOW_MS / 1000} seconds to take it back.`)
    speak(said.join(' '), d, spokenLang(a))
  }

  /** What ORA says in its own words about changes that did not go through: the reply was written before they were made. */
  const failureNotes = (proposals: AiAction[]) =>
    proposals.filter((p) => p.status === 'failed').map((p) => `Sorry, I couldn’t do “${p.summary}”${p.error ? `: ${p.error}` : '.'}`)

  /**
   * How a message reached ORA decides how it answers: something typed (or picked from the suggestions) gets its answer in text only;
   * something dictated with the microphone button is answered as the voice settings say; the name called out loud is answered aloud.
   */
  const send = async (text: string, via: 'typed' | 'dictated' | 'called' = 'typed') => {
    const t = text.trim()
    if (!t || thinking) return
    stopSpeaking()
    if (kept.current.length && asksToUndo(t)) return takeBack(t, via)
    const next: ChatMessage[] = [...messages, { id: crypto.randomUUID(), role: 'user', content: t }]
    setMessages(next)
    setInput('')
    setError(null)
    setThinking(true)
    const wait = ANSWER_WAIT_SECONDS
    let late = false
    // Stop waiting after a little while (the server itself gives up on the model after 5 seconds). The request itself cannot be called back, so a late answer is still shown if it comes:
    // whatever it changed is real and would otherwise have nothing in the chat to show it.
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
      // What it was asked to change is changed now, before its answer appears, so the answer never shows a change that has not happened.
      let made: Made = { proposals: res.proposals, undo: null, notes: [] }
      if (res.proposals.length) {
        try {
          made = await carryOut(assistant, data, res.proposals)
        } catch (e) {
          // Nothing was started (the data could not be read first), so nothing is changed and nothing is left waiting.
          void Promise.allSettled(res.proposals.map((p) => assistant.reject(p.id)))
          const why = e instanceof Error ? e.message : 'something went wrong'
          made = {
            proposals: res.proposals.map((p) => ({ ...p, status: 'rejected' as const, error: `Nothing was changed: ${why}` })),
            undo: null,
            notes: ['Sorry, I couldn’t make that change, so nothing has been changed.'],
          }
        }
      }
      const reply = [res.reply, ...made.notes, ...failureNotes(made.proposals)].join('\n')
      const id = crypto.randomUUID()
      setMessages((m) => [...m, { id, role: 'assistant', content: reply, proposals: made.proposals }])
      if (made.undo) {
        kept.current = [...kept.current, { ...made.undo, messageId: id, undone: false }].slice(-5)
        recordDeleted(user!.id, deletedBetween(made.undo.before, made.undo.after)) // for the task history
      }
      if (late) setError(null)
      if (res.proposals.length) void store.refresh()
      if (via === 'called') speakReply({ reply, proposals: made.proposals })
      else announce({ reply, proposals: made.proposals }, via === 'dictated')
    } catch (e) {
      window.clearTimeout(timer)
      if (late) return // already told them
      setError(e instanceof Error ? e.message : 'The assistant could not answer')
      if (live.current.device.soundEffects) playCue('problem', live.current.device.volume)
      if (via === 'called' || (via === 'dictated' && live.current.device.spokenUpdates)) speak('Something went wrong. Please try again.', live.current.device, spokenLang(live.current.account))
    } finally {
      if (!late) setThinking(false)
    }
  }

  // The latest send, for dictation that ends later (a send made from an old render would not know the conversation as it is by then).
  const sendNow = useRef(send)
  sendNow.current = send

  // Something said aloud after calling ORA by name is answered as soon as the last answer is done and the conversation is back.
  useEffect(() => {
    if (!voice || thinking || !hydrated) return
    clearVoice?.()
    void send(voice.text, 'called')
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

  /**
   * The person said "undo" (or the like). What ORA changed last is put back if that was less than 30 seconds ago, and ORA says what
   * happened in its own words. Past the 30 seconds it cannot be undone from here, and it says that too. This is not sent to the model:
   * it is the person's decision, it is instant, and the answer is always true to what was really done.
   */
  const takeBack = async (text: string, via: 'typed' | 'dictated' | 'called') => {
    const asked: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: text }
    setMessages((m) => [...m, asked])
    setInput('')
    setError(null)
    setThinking(true)
    lastActive.current = Date.now()
    const who = firstName(store.settings.display_name)
    const hi = who ? ` ${who}` : ''
    const open = kept.current.filter((k) => !k.undone && k.until > Date.now())
    const last = open[open.length - 1]
    let line: string
    let good = false
    if (!last) {
      line = kept.current.some((k) => !k.undone)
        ? `Sorry${hi}, that was more than ${UNDO_WINDOW_MS / 1000} seconds ago, so I can no longer undo it from here. Tell me what you would like changed and I will do that.`
        : `There is nothing left to undo${hi ? `, ${who}` : ''}.`
    } else {
      try {
        await undoChange(data, last.before, last.after)
        last.undone = true
        forgetDeleted(user!.id, deletedBetween(last.before, last.after).map((d) => d.id)) // they are tasks again, so not history
        // The log is told too. If that fails the data is still back as it was, and the cards say so.
        const marked = await assistant.markUndone(last.ids).catch(() => [] as AiAction[])
        const logged = new Map(marked.map((a) => [a.id, a]))
        setMessages((ms) => ms.map((m) => (m.id !== last.messageId ? m : {
          ...m,
          proposals: m.proposals?.map((p) => (last.ids.includes(p.id) ? (logged.get(p.id) ?? { ...p, status: 'undone' as const }) : p)),
        })))
        line = `Ok${hi}, I\u2019ve undone that. Anything else?`
        good = true
      } catch (e) {
        // Part of it may have been put back and part not, so trying again could make copies: it is not offered again.
        last.undone = true
        line = e instanceof Error ? e.message : 'I could not undo that. Please check your tasks.'
      }
    }
    setMessages((ms) => [...ms, { id: crypto.randomUUID(), role: 'assistant', content: line }])
    void store.refresh()
    setThinking(false)
    const { device: d, account: acc } = live.current
    if (d.soundEffects) playCue(good ? 'done' : 'problem', d.volume)
    if (via === 'called' || (via === 'dictated' && (d.readAloud || (good && d.spokenConfirmations)))) speak(line, d, spokenLang(acc))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void send(input)
  }

  const newChat = () => {
    cancelDictation()
    if (messages.length) archiveChat(user!.id, account.chatKeep, messages) // the one being left goes to the history
    kept.current = [] // what was changed in it can no longer be taken back from here
    setMessages([])
    setInput('')
    setError(null)
    field.current?.focus()
  }

  /**
   * Picks an earlier conversation up where it stopped, as soon as it is clicked in the history: there is no question first. The one on screen is not lost: it goes to the history first. The chosen one
   * leaves the history, because it is the chat again (and goes back there, as one conversation, when it ends).
   */
  const continuePast = (p: PastChat) => {
    if (thinking) return
    cancelDictation()
    if (messages.length) archiveChat(user!.id, account.chatKeep, messages)
    deleteChat(user!.id, account.chatKeep, p.id)
    kept.current = []
    setMessages(p.messages)
    setInput('')
    setError(null)
    setShowHistory(false)
    window.setTimeout(() => field.current?.focus(), 0)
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
    sendAfter.current = false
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
      const sendIt = sendAfter.current
      sendAfter.current = false
      if (cancelled.current) return
      // Send: what was already typed in the box and what was said go to the assistant at once. If it is still answering something else
      // the words are not lost: they wait in the box like any other dictation.
      const typed = live.current.input.trim()
      if (sendIt && !live.current.thinking && (typed || said)) void sendNow.current([typed, said].filter(Boolean).join(' '), 'dictated')
      else if (said) setInput((cur) => (cur ? `${cur} ${said}` : said))
      window.setTimeout(() => field.current?.focus(), 0)
    }
    recognizer.current = r
    setError(null)
    setListening(true)
    if (device.soundEffects) playCue('start', device.volume)
    try { r.start() } catch { setListening(false) }
  }

  /** Stop listening and turn what was said into text: in the message box to read first, or (with `thenSend`) sent at once. */
  const finishDictation = (thenSend = false) => {
    sendAfter.current = thenSend
    setListening(false)
    recognizer.current?.stop()
  }

  /** Stop listening and throw away what was said. */
  const cancelDictation = () => {
    cancelled.current = true
    sendAfter.current = false
    setListening(false)
    recognizer.current?.abort()
  }

  // The earlier conversations, read when the list is opened (newest first). The one on screen is not in it: it is the chat itself.
  const past = useMemo(() => (showHistory && user ? loadHistory(user.id, account.chatKeep) : []), [showHistory, user, account.chatKeep])
  const round = 'grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors duration-150 ease-calm'
  const iconBtn = 'grid h-9 w-9 place-items-center rounded-full text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink'
  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant')
  // What it is doing right now, in one word, so it is never unclear whether it is listening, thinking or speaking. Nothing is shown when it is doing none of these.
  const status = speaking ? 'Speaking' : listening ? 'Listening' : thinking ? 'Thinking' : null
  // The head of the panel is what the conversation is about (its first request, as in the history list). It stays the same for the
  // whole conversation and changes only when a new one starts.
  const topic = messages.length ? chatTitle(messages) : 'New conversation'

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
        <TwinAvatar size={36} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-5" title={topic}>{topic}</h2>
          {status && <p className="meta truncate" data-testid="chat-status">{status}</p>}
        </div>
        {speaking ? (
          <button onClick={stopSpeaking} aria-label="Stop speaking" title="Stop speaking (Esc)" className={iconBtn}><Square size={16} strokeWidth={1.5} /></button>
        ) : lastReply && canSpeak() ? (
          <button onClick={() => speak(lastReply.content, device, spokenLang(account))} aria-label="Repeat last reply" title="Repeat last reply" className={iconBtn}><Volume2 size={18} strokeWidth={1.5} /></button>
        ) : null}
        <button onClick={newChat} aria-label="New chat" title="New chat" className={iconBtn}><Plus size={18} strokeWidth={1.5} /></button>
        <button onClick={() => setShowHistory(true)} aria-label="Conversation history" title="History" className={iconBtn}><History size={18} strokeWidth={1.5} /></button>
        <button onClick={onClose} aria-label="Close chat" title="Close" className={iconBtn}><X className="x-turn" size={18} strokeWidth={1.5} /></button>
      </header>

      <div ref={scroller} className="rail-scroll min-h-0 flex-1 overflow-y-auto px-4 pt-4">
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
          </div>
        ) : (
          <div className="space-y-5 pb-4" role="log" aria-live="polite" aria-label="Conversation">
            {messages.map((m) => (
              <div key={m.id} className={cn('flex', m.role === 'user' && 'justify-end')}>
                {m.role === 'user' ? (
                  <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] bg-raised px-4 py-2.5 text-[12px] leading-5">{m.content}</p>
                ) : (
                  <div className="w-full space-y-3">
                    <p className="whitespace-pre-wrap break-words text-[12px] leading-5">{m.content}</p>
                    {m.proposals?.map((a) => <ChangeCard key={a.id} action={a} />)}
                  </div>
                )}
              </div>
            ))}
            {thinking && (
              <div role="status" className="flex h-5 items-center gap-1.5 px-1">
                <span className="sr-only">Thinking</span>
                {[0, 1, 2].map((i) => <span key={i} aria-hidden="true" className="typing-dot h-1.5 w-1.5 rounded-full bg-ink3" style={{ animationDelay: `${i * 160}ms` }} />)}
              </div>
            )}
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
          <RecordingBar onCancel={cancelDictation} onStop={() => finishDictation()} onSend={() => finishDictation(true)} canSend={!thinking} />
        ) : (
        <form onSubmit={submit} className="flex h-12 items-center gap-1 rounded-full border border-line bg-raised pl-4 pr-1.5 transition-shadow duration-150 ease-calm focus-within:ring-2 focus-within:ring-accent/40">
          <label htmlFor="chat-input" className="sr-only">Message {twin.name}</label>
          <input ref={field} id="chat-input" value={input}
            onChange={(e) => { setInput(e.target.value); if (speaking) stopSpeaking() }}
            placeholder={`Ask ${twin.name}`} autoComplete="off"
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

      {showHistory && (
        // No buttons along the bottom: clicking an earlier conversation carries on from it at once. Escape or a click outside closes this.
        <Dialog title="Conversation history" onClose={() => setShowHistory(false)}>
          {past.length === 0 ? (
            <p className="text-ink2">Earlier conversations with {twin.full} will be listed here.</p>
          ) : (
            <ul aria-label={`Your earlier conversations with ${twin.full}`} className="rail-scroll ruled max-h-[50vh] overflow-y-auto">
              {past.map((p) => (
                <li key={p.id}>
                  <button type="button" disabled={thinking} onClick={() => continuePast(p)} className="block w-full py-2.5 text-left disabled:opacity-50">
                    <span className="block truncate text-[14px] leading-5">{chatTitle(p.messages)}</span>
                    <span className="meta mt-0.5 block">{formatDay(new Date(p.at))}, {formatTime(new Date(p.at).toISOString())}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Dialog>
      )}
    </>
  )
}
