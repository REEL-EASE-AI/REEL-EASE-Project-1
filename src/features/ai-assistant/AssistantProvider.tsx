import { Mic } from '../../components/ui/PixelIcons'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { AssistantMark, type Mood } from '../../components/ui/AssistantMark'
import { useMedia } from '../../hooks/useMedia'
import { cn } from '../../lib/cn'
import { Button } from '../../components/ui/Button'
import { useLookAtPointer } from '../../lib/lookAtPointer'
import { ChatPanel } from './ChatPanel'
import { CallRing } from './CallRing'
import { useCallRing } from './useCallRing'
import { TWIN } from './twin'
import { WAKE_NAMES } from '../../lib/wakeWord'
import { markWakeAsked, setWakeOn, useWakeAsked, useWakeOn, useWakeStatus, useWakeWord, wakeSupported } from './wake'
import { SENSITIVITY_BARS, firstName, spokenLang, useOraAccount, useOraDevice } from '../ora/oraSettings'
import { playCue, speak, stopSpeaking, useSpeaking, warmVoices } from '../ora/voice'
import { CONVERSATION_CAP_MS, CONVERSATION_MS, endsConversation, isStopOnly } from './conversation'
import { asksToUndo } from './undoIntent'
import { isThinkingAloud, joinSpeech, looksUnfinished } from '../../../supabase/functions/_shared/dialogue'

interface AssistantUi {
  isOpen: boolean
  open(prompt?: string): void
  close(): void
  /** Something the person said aloud to ORA, with its name or while in conversation with it. The chat answers it, out loud, whether it is open or not. */
  say(text: string, named?: boolean): void
}

const Ctx = createContext<AssistantUi | null>(null)

export function useAssistantUi(): AssistantUi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAssistantUi must be used inside AssistantProvider')
  return v
}

/** Mounts the floating chat bubble once, above every page, so it is available everywhere. */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false)
  const [prompt, setPrompt] = useState<string | null>(null)
  const [voice, setVoice] = useState<{ text: string; n: number; named: boolean } | null>(null)
  const open = useCallback((p?: string) => { if (p) setPrompt(p); setOpen(true) }, [])
  const close = useCallback(() => setOpen(false), [])
  // Something said while the last thing is still waiting to be answered is added to it, so the two are answered together, once.
  const say = useCallback((text: string, named = true) => setVoice((v) => ({ text: v ? `${v.text} ${text}` : text, n: (v?.n ?? 0) + 1, named: named || Boolean(v?.named) })), [])
  const value = useMemo(() => ({ isOpen, open, close, say }), [isOpen, open, close, say])

  return (
    <Ctx.Provider value={value}>
      {children}
      <Bubble pendingPrompt={prompt} clearPrompt={() => setPrompt(null)} voice={voice} clearVoice={() => setVoice(null)} />
    </Ctx.Provider>
  )
}

const SIZE = 48 // the button is 48 CSS pixels square
const EDGE = 8 // it never goes closer than this to the window edge
const POS_KEY = 'taskflow.assistant.position'
const DRAG_START_PX = 6 // moving less than this is a click, not a drag

/** Where the button sits, as a share (0 to 1) of the room it can move in, so it stays put when the window is resized. */
interface Spot { x: number; y: number }
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const room = () => ({ w: Math.max(0, window.innerWidth - SIZE - 2 * EDGE), h: Math.max(0, window.innerHeight - SIZE - 2 * EDGE) })
const spotToPx = (s: Spot) => { const r = room(); return { left: EDGE + s.x * r.w, top: EDGE + s.y * r.h } }
const pxToSpot = (left: number, top: number): Spot => { const r = room(); return { x: r.w ? clamp01((left - EDGE) / r.w) : 0, y: r.h ? clamp01((top - EDGE) / r.h) : 0 } }

function readSpot(): Spot | null {
  try {
    const v = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') as Partial<Spot> | null
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: clamp01(v.x as number), y: clamp01(v.y as number) } : null
  } catch {
    return null
  }
}


/** Where the one-time question goes when the button has been moved: above it, or below it when it is near the top, lined up with its right edge. */
function offerBox(at: { left: number; top: number }) {
  const width = Math.min(288, window.innerWidth - 40)
  const left = Math.min(Math.max(at.left + SIZE - width, 12), window.innerWidth - width - 12)
  return at.top > 200 ? { left, right: 'auto', bottom: window.innerHeight - at.top + 12 } : { left, right: 'auto', top: at.top + SIZE + 12 }
}

/** Where the chat window goes so it opens next to the button wherever the user has put it. */
function panelBox(left: number, top: number) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const M = 12
  const GAP = 12
  const width = Math.min(400, vw - 2 * M)
  const above = top - GAP - M
  const below = vh - (top + SIZE) - GAP - M
  const placeAbove = above >= below
  const height = Math.max(Math.min(640, placeAbove ? above : below), Math.min(360, vh - 2 * M))
  const y = placeAbove ? Math.max(M, top - GAP - height) : Math.min(top + SIZE + GAP, vh - M - height)
  const toRight = left + SIZE / 2 > vw / 2
  const x = Math.min(Math.max(toRight ? left + SIZE - width : left, M), vw - width - M)
  return { left: x, top: y, width, height }
}

/**
 * Lets the user drag the button anywhere in the window. A short press still opens the chat; only a real
 * drag moves it. The place is remembered on this device until the user moves it again.
 * Keyboard: hold Alt and press an arrow key (add Shift for bigger steps).
 */
function useDraggableSpot(button: RefObject<HTMLButtonElement>) {
  const [spot, setSpot] = useState<Spot | null>(readSpot)
  const [dragging, setDragging] = useState(false)
  const [, setSize] = useState(0)
  const latest = useRef<Spot | null>(spot)
  const press = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  const swallowClick = useRef(false)

  useEffect(() => {
    const onResize = () => setSize((n) => n + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const move = (next: Spot) => { latest.current = next; setSpot(next) }
  const remember = () => {
    try { if (latest.current) localStorage.setItem(POS_KEY, JSON.stringify(latest.current)) } catch { /* private mode: the place just is not remembered */ }
  }
  const finish = (e: React.PointerEvent<HTMLButtonElement>, clicked: boolean) => {
    const d = press.current
    press.current = null
    if (button.current?.hasPointerCapture(e.pointerId)) button.current.releasePointerCapture(e.pointerId)
    if (!d?.moved) return
    setDragging(false)
    remember()
    if (clicked) { swallowClick.current = true; setTimeout(() => { swallowClick.current = false }, 0) }
  }

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const r = e.currentTarget.getBoundingClientRect()
      press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false }
      swallowClick.current = false
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const d = press.current
      if (!d || d.id !== e.pointerId) return
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      if (!d.moved) {
        if (Math.hypot(dx, dy) < DRAG_START_PX) return
        d.moved = true
        setDragging(true)
      }
      move(pxToSpot(d.left + dx, d.top + dy))
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => finish(e, true),
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => finish(e, false),
    onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
      if (!e.altKey || !dir) return
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      const step = e.shiftKey ? 96 : 24
      move(pxToSpot(r.left + dir[0]! * step, r.top + dir[1]! * step))
      remember()
    },
  }
  return { spot, dragging, handlers, swallowClick }
}

/** The name said over its voice is only a stop, not a call to be greeted: if it was cut off this recently, "Hi Ada." is not said. */
const CUT_MS = 4000
/** Words heard this recently mean the person is in the middle of saying something, so the end of the conversation waits for them. */
const TALKING_MS = 4000

/** A request that stops in the middle ("remind me to", "move it to the") is held this long for the rest of the sentence, and for at most this long in all, before it is taken as it is. */
const HOLD_MS = 1400
const HOLD_CAP_MS = 5000

/** What it says when called by name and nothing more was said: the greeting it was given, and the person's first name. It does not say its own name: the microphone would take that for being called again. */
const greeting = (heard: string, who: string) => `${heard === 'hello' || heard === 'hallo' ? 'Hello' : 'Hi'}${who ? ` ${who}` : ''}.`

function Bubble({ pendingPrompt, clearPrompt, voice, clearVoice }: { pendingPrompt: string | null; clearPrompt: () => void; voice: { text: string; n: number; named: boolean } | null; clearVoice: () => void }) {
  const { user, loading, holding } = useAuth()
  const { isOpen, close, open, say } = useAssistantUi()
  const { pathname } = useLocation()
  const inApp = pathname.startsWith('/app')
  const fab = useRef<HTMLButtonElement>(null)
  const [petted, setPetted] = useState(false)
  const { spot, dragging, handlers, swallowClick } = useDraggableSpot(fab)
  const wide = useMedia('(min-width: 640px) and (min-height: 501px)') // from here the chat is a window; below it, or on a phone held on its side, it fills the screen
  const panel = useRef<HTMLElement>(null)
  const twin = TWIN

  // Calling the twin by name. If the person turned this on (in Settings), it listens while the page is open and the chat is
  // not. When it hears its name the gradient outline comes out round the button, it greets the person, and it stays with them:
  // whatever they say next is a request, with no name needed, and it is answered out loud. The outline stays for 50 seconds after
  // the last thing said or answered (not counting the time it spends working or speaking), and goes at once when the pointer is moved over
  // the button, when the person says they are done, or when the chat is opened. It never opens the chat: that only happens when the
  // person presses the button.
  const [wakeOn] = useWakeOn(user?.id)
  const visible = usePageVisible()
  // ORA's own settings (Settings, ORA) come first: the microphone switch for this device stops all of it.
  const account = useOraAccount()
  const [device] = useOraDevice()
  const store = useStore()
  const allowed = device.micAllowed
  const listening = wakeOn && allowed && Boolean(user) && !holding && !isOpen && visible && inApp
  const wakeStatus = useWakeStatus()
  // A device that has never been asked is asked once, in the dashboard, whether to turn calling by name on (it is off until the person says so).
  const asked = useWakeAsked(user?.id)
  const offer = Boolean(user) && !holding && inApp && !store.loading && !wakeOn && allowed && !asked && !isOpen && visible && wakeSupported()
  // While it is speaking the ring does not read the microphone, or the outline would move to ORA's own voice. The microphone itself is
  // not let go of: the person's reply often comes the moment it stops, and it has to be measured against the room as it was, not
  // against their own voice (a fresh microphone takes the first thing it hears for the room, and the outline stops waving).
  // (In a conversation the speech recogniser stays on while it speaks, so the person can talk over it.)
  const speakingNow = useSpeaking()
  // The microphone is opened once the browser confirms it is listening, so the room is already known when the name is heard, and there
  // is no wait for it to open. From then on it stays open while the recogniser is only restarting (a pause while it speaks, a new
  // session) and is closed when listening stops for real, or the recogniser is blocked or has given up.
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!listening || wakeStatus === 'blocked' || wakeStatus === 'trouble') setArmed(false)
    else if (wakeStatus === 'listening') setArmed(true)
  }, [listening, wakeStatus])
  const ring = useCallRing(listening && armed, {
    muted: speakingNow,
    ...SENSITIVITY_BARS[account.sensitivity],
    noiseReduction: account.noiseReduction,
    echoCancellation: account.echoCancellation,
  })
  const cutAt = useRef(0) // when someone last talked over it
  // A request that sounds unfinished waits a moment for the rest of the sentence (the recogniser ends a sentence at the first pause, and people pause to think).
  const held = useRef<{ text: string; named: boolean; first: number; timer: ReturnType<typeof setTimeout> } | null>(null)
  const dropHeld = () => { if (held.current) clearTimeout(held.current.timer); held.current = null }
  const releaseHeld = () => { const h = held.current; held.current = null; if (h) say(h.text, h.named) }
  useEffect(() => () => { if (held.current) clearTimeout(held.current.timer) }, [])
  useEffect(() => { warmVoices() }, []) // some browsers only start loading their voices when first asked

  // The conversation. `conversing` is what the screen follows; the refs are what the callbacks (which run later) read.
  const [conversing, setConversing] = useState(false)
  const conversingRef = useRef(false)
  const [thinking, setThinking] = useState(false) // an answer is being waited for
  const [beat, setBeat] = useState(0) // goes up each time the person is heard, so the 50 seconds start again
  const busy = thinking || speakingNow || voice !== null
  const busyRef = useRef(false)
  busyRef.current = busy
  const closing = useRef(false) // the person said they were done while an answer was still on its way: it ends after the answer
  const epoch = useRef(0) // goes up when the person stops a conversation, so an answer still on its way is not spoken into the silence
  const lastTurn = useRef(0)
  const lastWords = useRef(0)
  const { stop: endCall, hold: holdRing, call: callRing } = ring
  const begin = () => {
    conversingRef.current = true
    closing.current = false
    lastTurn.current = Date.now()
    setConversing(true)
    setBeat((n) => n + 1)
    callRing()
  }
  const finish = useCallback((hard: boolean) => {
    if (!conversingRef.current && !hard) { endCall(); return }
    conversingRef.current = false
    closing.current = false
    setConversing(false)
    endCall()
    if (hard) { epoch.current += 1; stopSpeaking(); clearVoice(); dropHeld() } // the person stopped it: what it was saying, and what was still to be answered, go
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endCall])
  const finishRef = useRef(finish)
  finishRef.current = finish

  // The ring is held out for the whole conversation, so it never looks as if it stopped listening.
  useEffect(() => { holdRing(conversing) }, [conversing, holdRing])
  // The 50 seconds count only while it is neither working on an answer nor speaking. Voices that are still going (someone talking
  // to ORA, or to someone else) are waited for a little, up to the cap.
  useEffect(() => {
    if (!conversing || busy) return
    let id: ReturnType<typeof setTimeout>
    const check = () => {
      const now = Date.now()
      if (now - lastWords.current < TALKING_MS && now - lastTurn.current < CONVERSATION_CAP_MS) { id = setTimeout(check, TALKING_MS); return }
      finishRef.current(false)
    }
    id = setTimeout(check, CONVERSATION_MS)
    return () => clearTimeout(id)
  }, [conversing, busy, beat])
  // The person said they were done while it was busy: it finishes the answer first.
  useEffect(() => { if (closing.current && !busy) finishRef.current(false) }, [busy])

  useWakeWord({
    // In a conversation it keeps listening while it speaks, so it can be talked over; the ref, not the state, because begin() sets it
    // at once and the state a moment later (the first words are spoken in between, and the listening must not restart under them).
    // Outside a conversation it never listens to its own voice.
    active: listening && (conversingRef.current || !speakingNow),
    names: WAKE_NAMES,
    lang: account.language,
    conversing,
    onHeard: () => { ring.call(); if (device.soundEffects) playCue('start', device.volume) },
    onSpeech: () => {
      lastWords.current = Date.now(); ring.heard()
      // They are still talking: the held request waits for them, up to its cap.
      const h = held.current
      if (h && Date.now() - h.first < HOLD_CAP_MS) { clearTimeout(h.timer); h.timer = setTimeout(releaseHeld, HOLD_MS) }
    },
    // Only the name was said (perhaps with "hi" or "hello"): it greets the person by first name, and listens.
    onNameOnly: (heard) => {
      begin()
      if (Date.now() - cutAt.current < CUT_MS) return // the name was how it was stopped: it listens, it does not greet
      speak(greeting(heard, firstName(store.settings.display_name)), device, spokenLang(account), undefined)
    },
    // Someone is talking over it: it stops speaking, and what they said is the next thing it takes.
    onInterrupt: () => { cutAt.current = Date.now(); stopSpeaking() },
    // A request, with the name or, in conversation, without it: the chat deals with it and speaks the answer. Thanks and goodbye end the conversation.
    onCommand: (heard, namedNow) => {
      const before = held.current
      // "Hold on", "um": the person is thinking, between the two halves of a sentence. What was held waits for them (for a little while), and nothing is stopped.
      if (before && isThinkingAloud(heard) && Date.now() - before.first < HOLD_CAP_MS) { clearTimeout(before.timer); before.timer = setTimeout(releaseHeld, HOLD_MS); return }
      // The rest of a sentence that was held joins it, unless this is a stop, an undo or goodbye (those are not the end of what was held), or a new call by name (a new request).
      const alone = isStopOnly(heard) || endsConversation(heard) || asksToUndo(heard)
      let text = heard
      let named = namedNow
      if (before) { dropHeld(); if (!alone && !namedNow) { text = joinSpeech(before.text, heard); named = before.named } }
      if (endsConversation(text)) {
        if (!conversingRef.current) return // "thank you, ORA" to nobody in particular
        if (device.soundEffects) playCue('done', device.volume)
        if (busyRef.current) closing.current = true
        else finish(false)
        return
      }
      if (named || !conversingRef.current) begin()
      else { lastTurn.current = Date.now(); setBeat((n) => n + 1) }
      closing.current = false // a new request after "thanks" is taken: it was not the end after all
      // Only "stop" (or "wait", "hold on"): it stops talking and waits. What was still to be answered is let go, and an answer on its way is shown but not spoken.
      if (isStopOnly(text)) { epoch.current += 1; stopSpeaking(); clearVoice(); return }
      if (looksUnfinished(text) && !asksToUndo(text) && Date.now() - (before?.first ?? Date.now()) < HOLD_CAP_MS) {
        held.current = { text, named, first: before?.first ?? Date.now(), timer: setTimeout(releaseHeld, HOLD_MS) }
        return
      }
      say(text, named)
    },
    onBlocked: () => { if (user) setWakeOn(user.id, false) },
  })
  // Anything that stops the listening (the chat opening, the tab going to the background, signing out) ends the conversation with
  // it, so the ring is not left showing. An answer already on its way is still spoken.
  useEffect(() => { if (!listening || wakeStatus === 'trouble' || wakeStatus === 'blocked') { held.current && clearTimeout(held.current.timer); held.current = null; finishRef.current(false) } }, [listening, wakeStatus])
  const called = ring.state !== 'off'
  const showRing = useLinger(called && !isOpen, 300)
  // The microphone is on whenever it is really listening for its name, and the button always says so.
  const micOn = listening && wakeStatus === 'listening'
  // The small "Say ORA" note beside the button while the pointer (or the keyboard) is on it. It is only said while it is true: with
  // "Respond when I say ORA" off, saying the name does nothing, so nothing is promised. Above the button, unless the button has been
  // moved up against the top of the screen (then below it), and lined up with the button's right edge unless it is against the left one.
  const [note, setNote] = useState({ below: false, left: false })
  useLayoutEffect(() => {
    if (!petted) return
    const r = fab.current?.getBoundingClientRect()
    if (r) setNote({ below: r.top < 56, left: r.left < 40 })
  }, [petted, spot])

  // Activity older than the chosen number of days is deleted when Taskflo opens and when the choice changes: from the database
  // itself, not only the part of it this page has loaded.
  const swept = useRef('')
  useEffect(() => {
    if (!user || store.loading || !account.activityKeepDays) return
    const key = `${user.id}:${account.activityKeepDays}`
    if (swept.current === key) return
    swept.current = key
    void store.deleteActivity(account.activityKeepDays).catch(() => { swept.current = '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, store.loading, account.activityKeepDays])

  // Pressing anywhere outside the open chat (and outside its button, which toggles it) closes it.
  useEffect(() => {
    if (!isOpen) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null
      if (!t || panel.current?.contains(t) || fab.current?.contains(t)) return
      close()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [isOpen, close])

  // The assistant works from the signed-in user's own data, so a signed-out visitor sees no button and no chat.
  // If the user signs out with the chat open, it must not still be open the next time someone signs in.
  useEffect(() => { if (!user && !loading) close() }, [user, loading, close])
  // The button and the chat belong to the signed-in app (the dashboard and its pages): not the landing page, the Terms or the sign-in
  // pages. Leaving the app closes the chat, and it is not listening for its name out there. The conversation is kept in the tab.
  useEffect(() => { if (!inApp) close() }, [inApp, close])

  if (loading || !user || holding || !inApp) return null

  // Until the user moves it, the button sits bottom right, above the mobile tab bar (a floating pane 12px off the screen's foot).
  const fabPos = 'bottom-[84px] short:bottom-[68px] lg:bottom-6'
  const offerPos = 'bottom-[144px] short:bottom-[128px] lg:bottom-[84px]' // above the button, with a gap
  const panelPos = 'roomy:bottom-[152px] lg:bottom-24'
  const at = spot ? spotToPx(spot) : null
  const box = at && wide ? panelBox(at.left, at.top) : null
  const showNote = petted && listening && !dragging && !called // once the name has been heard there is nothing left to tell them to say

  return (
    <div className="print:hidden">
      <section ref={panel} role="dialog" aria-label={`${twin.name} chat`} aria-hidden={!isOpen}
        style={box ? { left: box.left, top: box.top, width: box.width, height: box.height, right: 'auto', bottom: 'auto' } : undefined}
        className={cn(
          // `hidden` must be a class here: a `flex` class would override the HTML hidden attribute.
          isOpen ? 'flex animate-rise' : 'hidden',
          'fixed inset-0 z-[45] flex-col bg-card roomy:inset-auto roomy:rounded-panel roomy:border roomy:border-line roomy:shadow-float',
          !box && 'roomy:right-6 roomy:h-[min(640px,calc(100dvh-180px))] roomy:w-[400px]',
          !box && panelPos,
        )}>
        <ChatPanel open={isOpen} onClose={close} pendingPrompt={pendingPrompt} clearPrompt={clearPrompt} voice={voice} clearVoice={clearVoice} onThinking={setThinking} voiceEpoch={() => epoch.current} key={user.id} />
      </section>

      <button ref={fab} onClick={() => { if (swallowClick.current) return; if (isOpen) close(); else open() }} {...handlers}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'mouse') return
          setPetted(true)
          if (conversingRef.current) finish(true) // the pointer moved onto the button: that is how the person stops it
        }} onPointerLeave={() => setPetted(false)}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setPetted(true)} onBlur={() => setPetted(false)} aria-label={isOpen ? `Close ${twin.name} chat` : `Open ${twin.name} chat`} aria-expanded={isOpen}
        aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
        title={showNote ? undefined : isOpen ? 'Close chat' : `Ask ${twin.name}. Drag to move it`}
        style={at ? { left: at.left, top: at.top } : undefined}
        className={cn(
          'fixed z-40 grid h-12 w-12 touch-none select-none place-items-center rounded-full bg-accent text-white shadow-glow',
          dragging ? 'cursor-grabbing scale-105' : 'cursor-grab transition-[transform,background-color] duration-150 ease-calm hover:scale-105 hover:bg-accent-hover active:scale-95',
          !at && cn('right-5 sm:right-6', fabPos),
        )}>
        {isOpen && <span aria-hidden="true" className="assistant-ring pointer-events-none absolute -inset-[7px] rounded-full" />}
        {showRing && <CallRing speaking={ring.state === 'voice'} level={ring.level} leaving={!called || isOpen} />}
        <FabFace target={fab} petted={petted || dragging} />
        {showNote && (
          // A speech bubble with a tail pointing at the button. It is only a picture of a hint: the microphone badge says it for a screen reader.
          <span aria-hidden="true" data-testid="say-ora-note"
            className={cn(
              'pointer-events-none absolute z-10 animate-rise whitespace-nowrap rounded-[12px] border border-line bg-card px-2.5 py-1 text-[11px] font-medium leading-4 text-ink shadow-float',
              note.below ? 'top-[calc(100%+10px)]' : 'bottom-[calc(100%+10px)]',
              note.left ? 'left-0' : 'right-0',
            )}>
            Say ORA
            <span className={cn(
              'absolute h-2 w-2 rotate-45 bg-card',
              note.below ? '-top-1 border-l border-t border-line' : '-bottom-1 border-b border-r border-line',
              note.left ? 'left-4' : 'right-4',
            )} />
          </span>
        )}
        {!isOpen && micOn && (
          <span role="img" aria-label={`Microphone on: listening for the name ${twin.name}`} title="Microphone on: listening for its name"
            className="absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full border-2 border-card bg-card text-accent">
            <Mic size={10} strokeWidth={2.25} aria-hidden="true" />
          </span>
        )}
      </button>
      {offer && (
        <section aria-label="Calling by voice" style={at ? offerBox(at) : undefined}
          className={cn('fixed z-40 w-[min(288px,calc(100vw-2.5rem))] animate-rise rounded-card border border-line bg-card p-4 shadow-float', !at && cn('right-5 sm:right-6', offerPos))}>
          <p className="text-[14px] font-medium">Talk to {twin.full} by voice?</p>
          <p className="mt-1 text-[13px] leading-5 text-ink2">Turn on “Respond when I say {twin.name}” on this device. Your browser will ask to use the microphone.</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => setWakeOn(user.id, true)}>Turn on</Button>
            <Button size="sm" variant="secondary" onClick={() => markWakeAsked(user.id)}>Not now</Button>
          </div>
        </section>
      )}
      {/* Said aloud to screen readers: the ring is only a picture. */}
      <p role="status" className="sr-only">{called && !isOpen ? `${twin.name} heard you. Press its button to open the chat.` : ''}</p>
    </div>
  )
}

/** True while `on`, and for `ms` after it turns off, so something can play its exit before it is taken away. */
function useLinger(on: boolean, ms: number): boolean {
  const [shown, setShown] = useState(on)
  useEffect(() => {
    if (on) { setShown(true); return }
    const t = setTimeout(() => setShown(false), ms)
    return () => clearTimeout(t)
  }, [on, ms])
  return on || shown
}

/** Whether this tab is the one being looked at. Nothing listens in a tab in the background. */
function usePageVisible(): boolean {
  return useSyncExternalStore(
    (cb) => { document.addEventListener('visibilitychange', cb); return () => document.removeEventListener('visibilitychange', cb) },
    () => document.visibilityState === 'visible',
    () => true,
  )
}

/**
 * The assistant's face on the floating button. Within about four inches of the button its eyes turn round and
 * follow the mouse (see useLookAtPointer, which the 404 picture's 0 uses too); while the button is hovered or focused it looks happy, as if being petted.
 */
function FabFace({ target, petted }: { target: RefObject<HTMLElement>; petted: boolean }) {
  const look = useLookAtPointer(target)
  const mood: Mood = petted ? 'happy' : look ? 'watching' : 'idle'
  return <AssistantMark size={28} mood={mood} look={look ?? undefined} className={petted ? 'nuzzle' : undefined} />
}
