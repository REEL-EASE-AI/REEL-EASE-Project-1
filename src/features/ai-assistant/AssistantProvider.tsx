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

function Bubble({ pendingPrompt, clearPrompt }: { pendingPrompt: string | null; clearPrompt: () => void }) {
  const { user, loading } = useAuth()
  const { isOpen, close, open } = useAssistantUi()
  const { pathname } = useLocation()
  const inApp = pathname.startsWith('/app')
  const fab = useRef<HTMLButtonElement>(null)
  const [petted, setPetted] = useState(false)
  if (loading) return null

  // Sits above the mobile tab bar inside the app.
  const fabPos = inApp ? 'bottom-[72px] lg:bottom-6' : 'bottom-5'
  const panelPos = inApp ? 'sm:bottom-[140px] lg:bottom-24' : 'sm:bottom-24'

  return (
    <div className="print:hidden">
      <section role="dialog" aria-label="TaskFlow AI chat" aria-hidden={!isOpen}
        className={cn(
          // `hidden` must be a class here: a `flex` class would override the HTML hidden attribute.
          isOpen ? 'flex animate-rise' : 'hidden',
          'fixed inset-0 z-[45] flex-col bg-card sm:inset-auto sm:right-6 sm:h-[min(640px,calc(100vh-180px))] sm:w-[400px] sm:rounded-panel sm:border sm:border-line sm:shadow-float',
          panelPos,
        )}>
        {user ? (
          <ChatPanel open={isOpen} onClose={close} pendingPrompt={pendingPrompt} clearPrompt={clearPrompt} key={user.id} />
        ) : (
          <VisitorPanel onClose={close} />
        )}
      </section>

      <button ref={fab} onClick={() => (isOpen ? close() : open())}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setPetted(true)} onPointerLeave={() => setPetted(false)}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setPetted(true)} onBlur={() => setPetted(false)} aria-label={isOpen ? 'Close TaskFlow AI chat' : 'Open TaskFlow AI chat'} aria-expanded={isOpen}
        title={isOpen ? 'Close chat' : 'Ask TaskFlow AI'}
        className={cn('fixed right-5 z-40 grid h-12 w-12 place-items-center rounded-full bg-accent text-white shadow-glow transition-[transform,background-color] duration-150 ease-calm hover:scale-105 hover:bg-accent-hover active:scale-95 sm:right-6', fabPos)}>
        <FabFace target={fab} petted={petted} />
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
