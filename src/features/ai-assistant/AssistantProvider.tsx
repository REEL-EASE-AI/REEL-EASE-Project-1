import { Mic } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { AssistantMark, type Mood } from '../../components/ui/AssistantMark'
import { useMedia } from '../../hooks/useMedia'
import { cn } from '../../lib/cn'
import { ChatPanel } from './ChatPanel'
import { CallRing } from './CallRing'
import { useCallRing } from './useCallRing'
import { TWIN } from './twin'
import { WAKE_NAMES } from '../../lib/wakeWord'
import { setWakeOn, useWakeOn, useWakeStatus, useWakeWord } from './wake'
import { SENSITIVITY_BARS, spokenLang, useOraAccount, useOraDevice } from '../ora/oraSettings'
import { playCue, speak, useSpeaking } from '../ora/voice'

interface AssistantUi {
  isOpen: boolean
  open(prompt?: string): void
  close(): void
  /** Something the person said aloud after calling ORA by name. The chat answers it, out loud, whether it is open or not. */
  say(text: string): void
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
  const [voice, setVoice] = useState<{ text: string; n: number } | null>(null)
  const open = useCallback((p?: string) => { if (p) setPrompt(p); setOpen(true) }, [])
  const close = useCallback(() => setOpen(false), [])
  const say = useCallback((text: string) => setVoice((v) => ({ text, n: (v?.n ?? 0) + 1 })), [])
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

/** What it says when called by name and nothing more was said. It does not say its own name: the microphone would take that for being called again. */
const ACK = "Yes? I'm listening."
/** How long, after saying that, it waits for the request. */
const ASK_MS = 8000
/** The listening stays off for this long after it stops speaking, so the end of its own voice is not heard as the person's. */
const HUSH_MS = 700

function Bubble({ pendingPrompt, clearPrompt, voice, clearVoice }: { pendingPrompt: string | null; clearPrompt: () => void; voice: { text: string; n: number } | null; clearVoice: () => void }) {
  const { user, loading, holding } = useAuth()
  const { isOpen, close, open, say } = useAssistantUi()
  const { pathname } = useLocation()
  const inApp = pathname.startsWith('/app')
  const fab = useRef<HTMLButtonElement>(null)
  const [petted, setPetted] = useState(false)
  const { spot, dragging, handlers, swallowClick } = useDraggableSpot(fab)
  const wide = useMedia('(min-width: 640px)') // from here the chat is a window; below it fills the screen
  const panel = useRef<HTMLElement>(null)
  const twin = TWIN

  // Calling the twin by name. If the person turned this on (in Settings), it listens while the page is open and the chat is
  // not. When it hears its name the gradient outline comes out round the button and stays while it can hear a voice: it
  // waves with the sound, goes back to the plain ring when the talking stops, and goes away after three seconds without a
  // voice. It never opens the chat: that only happens when the person presses the button.
  const [wakeOn] = useWakeOn(user?.id)
  const visible = usePageVisible()
  // ORA's own settings (Settings, ORA) come first: the microphone switch for this device stops all of it.
  const account = useOraAccount()
  const [device] = useOraDevice()
  const allowed = device.micAllowed
  const listening = wakeOn && allowed && Boolean(user) && !holding && !isOpen && visible && inApp
  const wakeStatus = useWakeStatus()
  // The microphone is read from the moment the browser confirms it is listening, so the room is already known when the name
  // is heard, and there is no wait for the microphone to open.
  const ring = useCallRing(listening && wakeStatus === 'listening', {
    ...SENSITIVITY_BARS[account.sensitivity],
    noiseReduction: account.noiseReduction,
    echoCancellation: account.echoCancellation,
  })
  // While it is speaking, and for a moment after, the microphone is not listening: it must not hear itself.
  const talking = useLinger(useSpeaking(), HUSH_MS)
  const asking = useRef<(ms: number) => void>(() => {})
  const wake = useWakeWord({
    active: listening && !talking,
    names: WAKE_NAMES,
    lang: account.language,
    onHeard: () => { ring.call(); if (device.soundEffects) playCue('start', device.volume) },
    onSpeech: ring.heard,
    // Only the name was said: it answers out loud, then waits a few seconds for what the person wants.
    onNameOnly: () => { if (!speak(ACK, device, spokenLang(account), () => asking.current(ASK_MS))) asking.current(ASK_MS) },
    // The name and a request in one breath, or the request after it was answered: the chat deals with it and speaks the answer.
    onCommand: say,
    onBlocked: () => { if (user) setWakeOn(user.id, false) },
  })
  asking.current = wake.listenForCommand
  // Anything that stops the listening (the chat opening, the tab going to the background, signing out) ends the call with it,
  // so it is not left showing.
  const { stop: endCall } = ring
  useEffect(() => { if (!listening) endCall() }, [listening, endCall])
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
  const store = useStore()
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

  // Until the user moves it, the button sits bottom right, above the mobile tab bar.
  const fabPos = 'bottom-[72px] lg:bottom-6'
  const panelPos = 'sm:bottom-[140px] lg:bottom-24'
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
          'fixed inset-0 z-[45] flex-col bg-card sm:inset-auto sm:rounded-panel sm:border sm:border-line sm:shadow-float',
          !box && 'sm:right-6 sm:h-[min(640px,calc(100vh-180px))] sm:w-[400px]',
          !box && panelPos,
        )}>
        <ChatPanel open={isOpen} onClose={close} pendingPrompt={pendingPrompt} clearPrompt={clearPrompt} voice={voice} clearVoice={clearVoice} key={user.id} />
      </section>

      <button ref={fab} onClick={() => { if (swallowClick.current) return; if (isOpen) close(); else open() }} {...handlers}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setPetted(true)} onPointerLeave={() => setPetted(false)}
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

/** Distance, in CSS pixels, at which the face starts to notice the pointer: 4 CSS inches. */
const NOTICE_PX = 4 * 96

/**
 * The assistant's face on the floating button. Within about four inches of the button its eyes turn round and
 * follow the mouse; while the button is hovered or focused it looks happy, as if being petted.
 */
function FabFace({ target, petted }: { target: RefObject<HTMLElement>; petted: boolean }) {
  const [look, setLook] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let last: PointerEvent | null = null

    const update = () => {
      frame = 0
      const el = target.current
      if (!last || !el) return
      const r = el.getBoundingClientRect()
      const dx = last.clientX - (r.left + r.width / 2)
      const dy = last.clientY - (r.top + r.height / 2)
      const dist = Math.hypot(dx, dy)
      if (dist - r.width / 2 > NOTICE_PX) return setLook((p) => (p === null ? p : null))
      // Full turn once the pointer is a little way off; ease towards the middle as it gets close.
      const k = dist === 0 ? 0 : Math.min(1, dist / 60) / dist
      const next = { x: Math.round(dx * k * 20) / 20, y: Math.round(dy * k * 20) / 20 }
      setLook((p) => (p && p.x === next.x && p.y === next.y ? p : next))
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || reduce.matches) return
      last = e
      if (!frame) frame = requestAnimationFrame(update)
    }
    const onLeave = () => { last = null; setLook(null) }

    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('mouseleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [target])

  const mood: Mood = petted ? 'happy' : look ? 'watching' : 'idle'
  return <AssistantMark size={28} mood={mood} look={look ?? undefined} className={petted ? 'nuzzle' : undefined} />
}
