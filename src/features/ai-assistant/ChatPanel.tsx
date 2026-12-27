import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlarmClock, CalendarDays, CalendarRange, History, ListOrdered, Mic, Plus, Square, Volume2, X } from '../../components/ui/PixelIcons'
import { ArrowDown, ArrowUp } from '../../components/ui/DotArrows'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { Dialog } from '../../components/ui/Dialog'
import { Notice } from '../../components/ui/Notice'
import { backend } from '../../services'
import type { AiAction, ChatMessage, Snapshot } from '../../types'
import { ChangeCard } from './ChangeCard'
import { UNDO_WINDOW_MS, carryOut, undoChange, type Made } from './changes'
import { asksToForget, asksToUndo } from './undoIntent'
import { asksWhatYouKnow } from './knowIntent'
import { spokenContext, threadFor, type Thread } from './spokenContext'
import { TWIN, TwinAvatar } from './twin'
import { RecordingBar } from './RecordingBar'
import { formatDay, formatTime } from '../../lib/dates'
import { cn } from '../../lib/cn'
import { useTheme } from '../../hooks/useTheme'
import type { UiAction } from '../../../supabase/functions/_shared/brain'
import { applyLearned, factId, firstName, isLearned } from '../../../supabase/functions/_shared/ora'
import { recognizerCtor, type Recognizer } from '../../lib/speech'
import { recognitionLang, spokenLang, useOraAccount, useOraDevice, useOraSaver } from '../ora/oraSettings'
import { processDictation } from '../ora/dictation'
import { canSpeak, playCue, speak, stopSpeaking, takeCutShort, trimFollowUp, useSpeaking } from '../ora/voice'
import { WAIT_WORD_MS, lineFor, markCutOff } from '../ora/spokenLines'
import { CHAT_CLEARED, CHAT_IDLE_CHECK_MS, CHAT_IDLE_MINUTES, archiveChat, chatTitle, deleteChat, loadChat, loadHistory, saveChat, type PastChat } from './chatMemory'
import { deletedBetween, deletedTasksBetween, forgetDeleted, recordDeleted } from '../tasks/taskHistory'
import { forgetDeletions, recordDeletions } from '../tasks/taskLog'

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
/**
 * One reply's changes, and the message that shows them, so the cards can be marked as undone. A reply may have changed tasks (`before`
 * and `after`), kept or dropped notes about the person (`notes`: the ids it added, and the text of those it dropped), or both.
 */
type Kept = { until: number; ids: string[]; before?: Snapshot; after?: Snapshot; notes?: { added: string[]; removed: string[] }; messageId: string; undone: boolean }

/** How long to wait, after Stop or Send, for the browser to finish writing down what was said. After that, what it has already heard is used. */
const FINISH_WAIT_MS = 4000
/** The browser's speech service ends its sessions by itself now and then (after a silence, or after about a minute). While the person is still recording it is started again, this many times at most. */
const MAX_RESTARTS = 30
/** A session that ends this soon after it started, this many times in a row, is not working: it is not started again. */
const QUICK_END_MS = 1000
const MAX_QUICK_ENDS = 3
/** Errors that mean the microphone or the speech service cannot be used: starting again would not help. */
const FATAL_ERRORS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow this site to use it, then try again',
  'service-not-allowed': 'The microphone is blocked. Allow this site to use it, then try again',
  'audio-capture': 'No microphone was found, or another app is using it',
  network: 'Voice typing could not reach the speech service. Check the connection and try again',
  'language-not-supported': 'Voice typing does not support this language. Change it in Settings, ORA',
}
const NOTHING_HEARD = 'Nothing was heard. Try again'

/** One recording by voice. Everything the browser's speech service says is kept here, not in shared variables, so a recording that is still being written down can never mix with the next one. */
interface Dictation {
  r: Recognizer | null
  /** What earlier sessions of the browser's service heard during this recording. */
  base: string
  /** What the current session has heard: the finished phrases and the one still being said. */
  now: string
  stopping: boolean
  /** Ended with Send: what was said goes straight to the assistant. */
  sendIt: boolean
  cancelled: boolean
  ended: boolean
  restarts: number
  quick: number
  startedAt: number
  /** The error that ended it, if the browser reported one. */
  error: string | null
  timer: number | undefined
  /** Ends the recording with what has been heard (set when it starts). */
  done: () => void
}

/** Lets go of a recogniser: it says nothing more and the microphone is free. */
function detach(r: Recognizer | null) {
  if (!r) return
  r.onresult = null
  r.onerror = null
  r.onend = null
  try { r.abort() } catch { /* already stopped */ }
}

/** Ends a recording without using anything it heard. */
function discardDictation(d: Dictation | null) {
  if (!d) return
  d.cancelled = true
  d.ended = true
  window.clearTimeout(d.timer)
  detach(d.r)
}

/** Everything the recogniser has heard in its session so far, the finished phrases and the one still being said, in order. */
const heardIn = (results: ArrayLike<ArrayLike<{ transcript: string }>>) =>
  Array.from({ length: results.length }, (_, i) => results[i]?.[0]?.transcript ?? '').join(' ').replace(/\s+/g, ' ').trim()

/** How long the chat waits for an answer before saying so. Not a setting. */
/** How long the chat waits before it says there is no answer yet: something said aloud has the server's short limit, something typed may be a long answer. */
const ANSWER_WAIT_SECONDS = { spoken: 10, typed: 30 }

export function ChatPanel({ open, onClose, pendingPrompt, clearPrompt, voice, clearVoice, onThinking, voiceEpoch }: {
  open: boolean
  onClose: () => void
  pendingPrompt: string | null
  clearPrompt: () => void
  /** Something the person said aloud after calling ORA by name. It is answered here, out loud, even while the chat is closed. */
  voice?: { text: string; n: number; named: boolean } | null
  clearVoice?: () => void
  /** Told when an answer is being waited for, and when it is no longer. */
  onThinking?: (thinking: boolean) => void
  /** Which conversation by voice is going on. When it has changed by the time an answer to something said aloud arrives (the person stopped it), the answer is shown but not spoken. */
  voiceEpoch?: () => number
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
  const saveOra = useOraSaver()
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
  // The conversation by voice that is going on, so what was said a minute ago is still known (see spokenContext.ts).
  const thread = useRef<Thread | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [listening, setListening] = useState(false)
  /** Stop or Send was pressed and the browser is still writing down what was said: a new recording waits for it. */
  const [finishing, setFinishing] = useState(false)
  const [atBottom, setAtBottom] = useState(true)
  const scroller = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  /** The recording in progress, or being written down. */
  const dictation = useRef<Dictation | null>(null)
  const canDictate = useMemo(() => recognizerCtor() !== null, [])
  const hasChat = messages.length > 0 || thinking
  const lang = recognitionLang(account)

  useEffect(() => { onThinking?.(thinking) }, [thinking, onThinking])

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

  useEffect(() => () => { discardDictation(dictation.current) }, [])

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

  /**
   * Keeps or drops the notes about the person that the assistant asked for. They are checked again here (what comes from a model is never
   * trusted) and saved in the person's own settings, where they are listed for them. Resolves with what to say if it could not be saved,
   * and what it takes to put the notes back.
   */
  const learn = async (actions: UiAction[] | undefined): Promise<{ notes: string[]; undo: Kept['notes'] | null }> => {
    const learned = (actions ?? []).filter(isLearned)
    if (!learned.length || !live.current.account.learn) return { notes: [], undo: null }
    let before: string[] = []
    let after: string[] = []
    try {
      await saveOra((cur) => { before = cur.memory; after = applyLearned(cur.memory, learned); return { memory: after } })
    } catch {
      return { notes: ['Sorry, I couldn’t save that to what I know about you, so nothing was kept.'], undo: null }
    }
    const added = after.filter((n) => !before.includes(n)).map(factId)
    const removed = before.filter((n) => !after.includes(n))
    return { notes: [], undo: added.length || removed.length ? { added, removed } : null }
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
    // It says what it did and nothing more: no offer of more help (it is already listening) and no word about how long a change can be taken back.
    speak(trimFollowUp(res.reply), d, spokenLang(a))
  }

  /** What ORA says in its own words about changes that did not go through: the reply was written before they were made. */
  const failureNotes = (proposals: AiAction[]) =>
    proposals.filter((p) => p.status === 'failed').map((p) => `Sorry, I couldn’t do “${p.summary}”${p.error ? `: ${p.error}` : '.'}`)

  /**
   * How a message reached ORA decides how it answers: something typed (or picked from the suggestions) gets its answer in text only;
   * something dictated with the microphone button is answered as the voice settings say; the name called out loud is answered aloud.
   */
  const send = async (text: string, via: 'typed' | 'dictated' | 'called' = 'typed', named = true) => {
    const t = text.trim()
    if (!t || thinking) return
    stopSpeaking()
    const cutOff = takeCutShort() // what it was saying when it was stopped, if it was: the model is told, so it does not say it all again
    const epoch = voiceEpoch?.() ?? 0
    const wanted = () => via !== 'called' || (voiceEpoch?.() ?? 0) === epoch // the person has not stopped the conversation since
    // Something that changed tasks can always be answered here ("undo", or that it is too late). Something that only kept a note can be taken back for 30 seconds too;
    // after that "forget that" is a request like any other, for the assistant, which has the notes and their ids.
    // ("forget that" once the 30 seconds are over is for the assistant, which knows the notes: a task that was changed earlier does not make it an undo.)
    const open = kept.current.some((k) => !k.undone && k.until > Date.now())
    if ((open || (kept.current.some((k) => k.before) && !asksToForget(t))) && asksToUndo(t)) return takeBack(t, via, wanted)
    if (asksWhatYouKnow(t)) return tellNotes(t, via, wanted)
    const mine: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: t }
    const next: ChatMessage[] = [...messages, mine]
    thread.current = via === 'called' ? threadFor(thread.current, mine.id, messages, Date.now()) : null // something typed ends the conversation by voice
    setMessages(next)
    setInput('')
    setError(null)
    setThinking(true)
    // The answer will be read out loud when the person spoke to it, or dictated it and has asked for replies to be read aloud: that answer is asked for short, and not waited for as long.
    const aloud = via === 'called' || (via === 'dictated' && live.current.device.readAloud)
    const wait = aloud ? ANSWER_WAIT_SECONDS.spoken : ANSWER_WAIT_SECONDS.typed
    let late = false
    // Stop waiting after a little while (the server itself gives up on the model after 8 seconds when it was spoken). The request itself cannot be called back, so a late answer is still shown if it comes:
    // whatever it changed is real and would otherwise have nothing in the chat to show it.
    const timer = window.setTimeout(() => {
      late = true
      setThinking(false)
      setError(`${twin.full} has not answered in ${wait} seconds. If it answers late, the answer will still appear here.`)
      if (live.current.device.soundEffects) playCue('problem', live.current.device.volume)
      window.clearTimeout(word)
      if (via === 'called' && named && wanted()) speak(lineFor('slow'), live.current.device, spokenLang(live.current.account))
    }, wait * 1000)
    // A conversation by voice does not go quiet while the answer is slow: after a moment it says a word, which the answer replaces when it comes.
    const word = via === 'called' && named ? window.setTimeout(() => { if (!late && wanted()) speak(lineFor('wait'), live.current.device, spokenLang(live.current.account)) }, WAIT_WORD_MS) : 0
    try {
      // Said aloud: only the latest few messages go along (all of the conversation by voice, while there is one), and the answer is asked for short, because it will be spoken.
      const sent = markCutOff(next.filter((m) => !m.local), aloud ? cutOff : null) // what it knows about the person is told to the model by the server, from the notes themselves, and only while learning is on
      const res = await (via === 'called' ? assistant.send(spokenContext(sent, thread.current?.from ?? null), store, { spoken: true }) : aloud ? assistant.send(sent, store, { spoken: true }) : assistant.send(sent, store))
      setEngine(assistant.kind)
      runUi(res.ui)
      window.clearTimeout(timer)
      window.clearTimeout(word)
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
      // What it learned about the person is kept the same way, before its answer appears, so the answer never says it kept something that was not saved.
      const learnt = await learn(res.ui)
      const reply = [res.reply, ...made.notes, ...learnt.notes, ...failureNotes(made.proposals)].join('\n')
      const id = crypto.randomUUID()
      setMessages((m) => [...m, { id, role: 'assistant', content: reply, proposals: made.proposals }])
      if (made.undo || learnt.undo) {
        kept.current = [...kept.current, { ...(made.undo ?? { until: Date.now() + UNDO_WINDOW_MS, ids: [] }), ...(learnt.undo ? { notes: learnt.undo } : {}), messageId: id, undone: false }].slice(-5)
      }
      if (made.undo) {
        recordDeleted(user!.id, deletedBetween(made.undo.before, made.undo.after)) // for the task history
        recordDeletions(user!.id, deletedTasksBetween(made.undo.before, made.undo.after)) // and the Progress chart
      }
      if (via === 'called' && thread.current) thread.current = { ...thread.current, at: Date.now() } // the quiet is counted from the answer, not from the question
      if (late) setError(null)
      if (res.proposals.length) void store.refresh()
      if (via === 'called') { if (!late && wanted()) speakReply({ reply, proposals: made.proposals }) } // an answer that comes after it said it was taking too long, or after the person stopped it, is only shown
      else announce({ reply, proposals: made.proposals }, via === 'dictated')
    } catch (e) {
      window.clearTimeout(timer)
      window.clearTimeout(word)
      if (late) return // already told them
      setError(e instanceof Error ? e.message : 'The assistant could not answer')
      if (live.current.device.soundEffects) playCue('problem', live.current.device.volume)
      // A sentence it took for a request that was not meant for it is not worth an apology out loud: it is only told when it was called by name.
      if ((via === 'called' && named && wanted()) || (via === 'dictated' && live.current.device.spokenUpdates)) speak(lineFor('failed'), live.current.device, spokenLang(live.current.account))
    } finally {
      if (!late) setThinking(false)
    }
  }

  // The latest send, for dictation that ends later (a send made from an old render would not know the conversation as it is by then).
  const sendNow = useRef(send)
  sendNow.current = send

  // Something said aloud to ORA is answered as soon as the last answer is done (and has been spoken: starting the next would cut it off).
  useEffect(() => {
    if (!voice || thinking || speaking || !hydrated) return
    clearVoice?.()
    void send(voice.text, 'called', voice.named)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice, thinking, speaking, hydrated])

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
  const takeBack = async (text: string, via: 'typed' | 'dictated' | 'called', wanted: () => boolean = () => true) => {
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
      line = kept.current.some((k) => !k.undone && k.before)
        ? `Sorry${hi}, that was more than ${UNDO_WINDOW_MS / 1000} seconds ago, so I can no longer undo it from here. Tell me what you would like changed and I will do that.`
        : `There is nothing left to undo${hi ? `, ${who}` : ''}.`
    } else {
      try {
        if (last.before && last.after) {
          await undoChange(data, last.before, last.after)
          last.undone = true
          forgetDeleted(user!.id, deletedBetween(last.before, last.after).map((d) => d.id)) // they are tasks again, so not history
          forgetDeletions(user!.id, deletedTasksBetween(last.before, last.after)) // and not deleted
          // The log is told too. If that fails the data is still back as it was, and the cards say so.
          const marked = last.ids.length ? await assistant.markUndone(last.ids).catch(() => [] as AiAction[]) : []
          const logged = new Map(marked.map((a) => [a.id, a]))
          setMessages((ms) => ms.map((m) => (m.id !== last.messageId ? m : {
            ...m,
            proposals: m.proposals?.map((p) => (last.ids.includes(p.id) ? (logged.get(p.id) ?? { ...p, status: 'undone' as const }) : p)),
          })))
        }
        // What it kept about the person, or dropped, in that reply is put back too: only this reply's notes, so anything else changed
        // in Settings since is left alone.
        if (last.notes) {
          const { added, removed } = last.notes
          last.undone = true
          await saveOra((cur) => ({ memory: applyLearned(cur.memory, [...added.map((id) => ({ type: 'forget', id })), ...removed.map((text) => ({ type: 'remember', id: factId(text), text }))]) }))
        }
        last.undone = true
        line = last.before ? `Ok${hi}, I\u2019ve undone that. Anything else?` : last.notes && !last.notes.added.length ? `Ok${hi}, I\u2019ve put that back. Anything else?` : `Ok${hi}, I\u2019ve forgotten that. Anything else?`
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
    if ((via === 'called' && wanted()) || (via === 'dictated' && (d.readAloud || (good && d.spokenConfirmations)))) speak(via === 'called' ? trimFollowUp(line) : line, d, spokenLang(acc))
  }

  /**
   * "What do you know about me": answered from the saved notes themselves, exactly, without the model, so it never says more or less than is
   * really kept. Something typed gets text only; something said aloud gets a short spoken version.
   */
  const tellNotes = (text: string, via: 'typed' | 'dictated' | 'called', wanted: () => boolean = () => true) => {
    const { account: acc, device: d } = live.current
    const notes = acc.memory
    const aloud = (via === 'called' && wanted()) || (via === 'dictated' && d.readAloud)
    const shown = notes.slice(0, 3)
    const spokenList = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0] ?? ''
    let line: string
    const spokenForm = via === 'called' || (via === 'dictated' && aloud)
    if (!notes.length) line = engine === 'basic' ? 'I am the basic helper, so I do not learn about you.' : 'I have not learned anything about you yet.'
    else if (spokenForm) line = `I know ${notes.length} ${notes.length === 1 ? 'thing' : 'things'} about you: ${spokenList}${notes.length > 3 ? `, and ${notes.length - 3} more` : ''}.`
    else line = `Here is what I know about you:\n${notes.map((n) => `- ${n}`).join('\n')}`
    // Saved notes that are not in use say so, on a line of their own so it is not read as one of them.
    if (notes.length && (engine === 'basic' || !acc.learn)) line += `${spokenForm ? ' ' : '\n'}I am not using these${engine === 'basic' ? ', because no AI model is connected' : ' while learning is switched off'}.`
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'user', content: text, local: true }, { id: crypto.randomUUID(), role: 'assistant', content: line, local: true }])
    setInput('')
    setError(null)
    lastActive.current = Date.now()
    if (aloud) speak(via === 'called' ? trimFollowUp(line) : line, d, spokenLang(acc))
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
    if (!Ctor || !device.micAllowed || finishing) return
    stopSpeaking()
    discardDictation(dictation.current) // one still open is let go of first: the browser can listen for only one at a time
    const d: Dictation = { r: null, base: '', now: '', stopping: false, sendIt: false, cancelled: false, ended: false, restarts: 0, quick: 0, startedAt: 0, error: null, timer: undefined, done: () => {} }
    dictation.current = d

    /** The recording is over: what was said goes into the message box, or to the assistant with Send. Never more than once. */
    const done = () => {
      if (d.ended) return
      d.ended = true
      window.clearTimeout(d.timer)
      detach(d.r) // lets go of the microphone even if the browser never said it had finished
      if (dictation.current === d) dictation.current = null
      setListening(false)
      setFinishing(false)
      if (d.cancelled) return
      const said = processDictation([d.base, d.now].filter(Boolean).join(' '), { ...live.current.account, lang })
      const typed = live.current.input.trim()
      if (!said && !(d.sendIt && typed)) {
        // Nothing to write down: it says why, never nothing at all.
        const why = d.error ? (FATAL_ERRORS[d.error] ?? (d.error === 'no-speech' || d.error === 'aborted' ? NOTHING_HEARD : 'Could not use the microphone. Try again')) : NOTHING_HEARD
        setError(why)
        window.setTimeout(() => field.current?.focus(), 0)
        return
      }
      // Send: what was already typed in the box and what was said go to the assistant at once. If it is still answering something else
      // the words are not lost: they wait in the box like any other dictation.
      if (d.sendIt && !live.current.thinking) void sendNow.current([typed, said].filter(Boolean).join(' '), 'dictated')
      else if (said) setInput((cur) => (cur ? `${cur} ${said}` : said))
      window.setTimeout(() => field.current?.focus(), 0)
    }
    d.done = done

    /** One session of the browser's speech service. There may be several in one recording (see MAX_RESTARTS). */
    const open = () => {
      const r = new Ctor()
      r.lang = lang
      r.interimResults = true // what was said is known as it is said, not only once the browser has finished a phrase
      r.continuous = true // keep listening until the user presses stop
      d.r = r
      d.now = ''
      d.startedAt = Date.now()
      const mine = () => !d.ended && d.r === r // anything a session says after it was let go of is ignored
      r.onresult = (e) => { if (mine()) d.now = heardIn(e.results) }
      r.onerror = (e) => { if (mine() && e.error) d.error = e.error }
      r.onend = () => {
        if (!mine()) return
        d.quick = Date.now() - d.startedAt < QUICK_END_MS ? d.quick + 1 : 0
        const fatal = d.error !== null && d.error in FATAL_ERRORS
        if (d.stopping || fatal || d.restarts >= MAX_RESTARTS || d.quick >= MAX_QUICK_ENDS) { done(); return }
        // The service ended by itself while the person is still recording: it starts again, with what it heard kept.
        d.restarts += 1
        d.base = [d.base, d.now].filter(Boolean).join(' ')
        d.error = null
        open()
      }
      try { r.start() } catch { d.error = 'start'; done() }
    }

    setError(null)
    setFinishing(false)
    setListening(true)
    if (device.soundEffects) playCue('start', device.volume)
    open()
  }

  /** Stop listening and turn what was said into text: in the message box to read first, or (with `thenSend`) sent at once. */
  const finishDictation = (thenSend = false) => {
    const d = dictation.current
    setListening(false)
    if (!d || d.ended) return
    d.sendIt = thenSend
    d.stopping = true
    setFinishing(true) // the browser is writing down the last words: shown until it has, and a new recording waits for it
    // The browser ends the session itself once it has the last words. If it does not, what it has heard so far is used.
    d.timer = window.setTimeout(d.done, FINISH_WAIT_MS)
    try { d.r?.stop() } catch { d.done() }
  }

  /** Stop listening and throw away what was said. */
  const cancelDictation = () => {
    discardDictation(dictation.current)
    dictation.current = null
    setListening(false)
    setFinishing(false)
  }

  // The earlier conversations, read when the list is opened (newest first). The one on screen is not in it: it is the chat itself.
  const past = useMemo(() => (showHistory && user ? loadHistory(user.id, account.chatKeep) : []), [showHistory, user, account.chatKeep])
  const round = 'grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors duration-150 ease-calm'
  const iconBtn = 'grid h-9 w-9 place-items-center rounded-full text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink'
  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant')
  // What it is doing right now, in one word, so it is never unclear whether it is listening, thinking or speaking. Nothing is shown when it is doing none of these.
  const status = speaking ? 'Speaking' : listening ? 'Listening' : thinking || finishing ? 'Thinking' : null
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
            <button type="button" onClick={startDictation} aria-label="Dictate" disabled={!device.micAllowed || finishing}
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
