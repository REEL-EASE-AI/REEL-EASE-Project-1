import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { X } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { AssistantMark, type Mood } from '../../components/ui/AssistantMark'
import { Button } from '../../components/ui/Button'
import { cn } from '../../lib/cn'
import { ChatPanel } from './ChatPanel'

interface AssistantUi {
  isOpen: boolean
  open(prompt?: string): void
  close(): void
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
  const open = useCallback((p?: string) => { if (p) setPrompt(p); setOpen(true) }, [])
  const close = useCallback(() => setOpen(false), [])
  const value = useMemo(() => ({ isOpen, open, close }), [isOpen, open, close])

  return (
    <Ctx.Provider value={value}>
      {children}
      <Bubble pendingPrompt={prompt} clearPrompt={() => setPrompt(null)} />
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

function useMedia(query: string): boolean {
  const supported = typeof window.matchMedia === 'function'
  const [on, setOn] = useState(() => supported && window.matchMedia(query).matches)
  useEffect(() => {
    if (!supported) return
    const m = window.matchMedia(query)
    const f = () => setOn(m.matches)
    f()
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [query, supported])
  return on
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

function Bubble({ pendingPrompt, clearPrompt }: { pendingPrompt: string | null; clearPrompt: () => void }) {
  const { user, loading } = useAuth()
  const { isOpen, close, open } = useAssistantUi()
  const { pathname } = useLocation()
  const inApp = pathname.startsWith('/app')
  const fab = useRef<HTMLButtonElement>(null)
  const [petted, setPetted] = useState(false)
  const { spot, dragging, handlers, swallowClick } = useDraggableSpot(fab)
  const wide = useMedia('(min-width: 640px)') // from here the chat is a window; below it fills the screen
  if (loading) return null

  // Until the user moves it, the button sits bottom right (above the mobile tab bar inside the app).
  const fabPos = inApp ? 'bottom-[72px] lg:bottom-6' : 'bottom-5'
  const panelPos = inApp ? 'sm:bottom-[140px] lg:bottom-24' : 'sm:bottom-24'
  const at = spot ? spotToPx(spot) : null
  const box = at && wide ? panelBox(at.left, at.top) : null

  return (
    <div className="print:hidden">
      <section role="dialog" aria-label="TaskFlow AI chat" aria-hidden={!isOpen}
        style={box ? { left: box.left, top: box.top, width: box.width, height: box.height, right: 'auto', bottom: 'auto' } : undefined}
        className={cn(
          // `hidden` must be a class here: a `flex` class would override the HTML hidden attribute.
          isOpen ? 'flex animate-rise' : 'hidden',
          'fixed inset-0 z-[45] flex-col bg-card sm:inset-auto sm:rounded-panel sm:border sm:border-line sm:shadow-float',
          !box && 'sm:right-6 sm:h-[min(640px,calc(100vh-180px))] sm:w-[400px]',
          !box && panelPos,
        )}>
        {user ? (
          <ChatPanel open={isOpen} onClose={close} pendingPrompt={pendingPrompt} clearPrompt={clearPrompt} key={user.id} />
        ) : (
          <VisitorPanel onClose={close} />
        )}
      </section>

      <button ref={fab} onClick={() => { if (swallowClick.current) return; if (isOpen) close(); else open() }} {...handlers}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setPetted(true)} onPointerLeave={() => setPetted(false)}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setPetted(true)} onBlur={() => setPetted(false)} aria-label={isOpen ? 'Close TaskFlow AI chat' : 'Open TaskFlow AI chat'} aria-expanded={isOpen}
        aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
        title={isOpen ? 'Close chat' : 'Ask TaskFlow AI. Drag to move it'}
        style={at ? { left: at.left, top: at.top } : undefined}
        className={cn(
          'fixed z-40 grid h-12 w-12 touch-none select-none place-items-center rounded-full bg-accent text-white shadow-glow',
          dragging ? 'cursor-grabbing scale-105' : 'cursor-grab transition-[transform,background-color] duration-150 ease-calm hover:scale-105 hover:bg-accent-hover active:scale-95',
          !at && cn('right-5 sm:right-6', fabPos),
        )}>
        <FabFace target={fab} petted={petted || dragging} />
        {!isOpen && user && <WaitingDot />}
      </button>
    </div>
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

/** Red dot on the bubble when the assistant has proposed something that is waiting for approval. */
function WaitingDot() {
  const { actions } = useStore()
  if (!actions.some((a) => a.status === 'proposed')) return null
  return <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-card bg-danger" aria-label="A proposal is waiting" />
}

/** Visitors cannot use the assistant: it reads the signed-in user's own data. */
function VisitorPanel({ onClose }: { onClose: () => void }) {
  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-semibold text-white">AI</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-5">TaskFlow AI</h2>
          <p className="meta">Your personal assistant</p>
        </div>
        <button onClick={onClose} aria-label="Close chat" className="grid h-9 w-9 place-items-center rounded-full text-ink2 hover:bg-raised"><X size={18} strokeWidth={1.5} /></button>
      </header>
      <div className="flex flex-1 flex-col justify-center px-6 pb-10">
        <h3 className="text-[22px] font-medium leading-8">Sign in to chat</h3>
        <p className="mt-2 text-ink2">The assistant works from your own lists, tasks and schedule, so it needs your account. It never sees anyone else's data and changes nothing without your approval.</p>
        <div className="mt-6 flex gap-3">
          <Link to="/login" onClick={onClose}><Button>Log in</Button></Link>
          <Link to="/register" onClick={onClose}><Button variant="secondary">Create account</Button></Link>
        </div>
      </div>
    </>
  )
}
