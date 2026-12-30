import { Bell, Check, CircleHelp, Search } from '../../../components/ui/PixelIcons'
import { useRef, type ReactNode, type RefObject } from 'react'
import { Logo } from '../../../components/ui/Logo'
import { LiquidGlass } from '../../../components/ui/LiquidGlass'
import { TabThumb } from '../../../components/ui/TabThumb'
import { DashboardIcon, ProgressIcon, ScheduleIcon, SettingsIcon, TasksIcon, type NavIcon } from '../../../components/ui/NavIcons'
import { cn } from '../../../lib/cn'
import { Pointer, useWidth, type PointerState } from './engine'

/** The size the drawing is made at, and the size it is made at for a narrow screen. It is then scaled to the width it has. */
const WIDE = { w: 880, h: 540 }
const NARROW = { w: 520, h: 640 }
/** Below this width (of the window) the drawing is the narrow one: a phone, with the tab bar along the bottom. */
const NARROW_BELOW = 640

/** Red, yellow and green, the same fill as the window buttons on the rest of the page. */
const DOTS = ['bg-[#ff5f57]', 'bg-[#febc2e]', 'bg-[#28c840]']

/**
 * A window with three dots, holding a drawing of the app that scales to the width it is given. The drawing is hidden from screen
 * readers (each scene has a sentence for them), and it cannot be clicked: it is a picture of the app, not the app.
 */
export function DemoWindow({ canvas, pointer, pulse, children }: {
  canvas: RefObject<HTMLDivElement>
  pointer: PointerState | null
  pulse: number
  children: (compact: boolean) => ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const width = useWidth(box)
  const compact = width > 0 && width < NARROW_BELOW
  const size = compact ? NARROW : WIDE
  const scale = width ? width / size.w : 1
  return (
    <div className="overflow-hidden rounded-2xl border border-ink/[0.12] bg-card">
      <div className="flex gap-1.5 border-b border-ink/[0.12] px-4 py-3" aria-hidden="true">
        {DOTS.map((c) => <span key={c} className={`h-2.5 w-2.5 rounded-full ${c}`} />)}
      </div>
      <div ref={box} aria-hidden="true" className="pointer-events-none relative w-full select-none overflow-hidden" style={{ height: size.h * scale }}>
        <div ref={canvas} className="absolute left-0 top-0 origin-top-left bg-page text-ink" style={{ width: size.w, height: size.h, transform: `scale(${scale})` }}>
          {children(compact)}
          {pointer && <Pointer {...pointer} pulse={pulse} />}
        </div>
      </div>
    </div>
  )
}

export type Place = 'dashboard' | 'tasks' | 'schedule' | 'productivity'

const PLACES: Array<{ id: Place; name: string; short: string; icon: NavIcon }> = [
  { id: 'dashboard', name: 'Dashboard', short: 'Home', icon: DashboardIcon },
  { id: 'tasks', name: 'My Tasks', short: 'Tasks', icon: TasksIcon },
  { id: 'schedule', name: 'My Schedule', short: 'Schedule', icon: ScheduleIcon },
  { id: 'productivity', name: 'Productivity', short: 'Progress', icon: ProgressIcon },
]

/** The little face on the assistant's button. */
function OraFace() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="5" stroke="#fff" strokeWidth="2" />
      <circle cx="9" cy="12" r="1.6" fill="#fff" /><circle cx="15" cy="12" r="1.6" fill="#fff" />
    </svg>
  )
}

/**
 * The app around a page, as it is drawn on the screen it is on. On a desktop: the slim bar along the top (logo and where you are on the left;
 * feedback, search, help, notifications and your account on the right) and the rail of icons down the left. On a phone: the small header with
 * the bell and the picture, and the tab bar, a pane of glass floating over the foot of the page. The assistant's button is on every page.
 * `ora` draws its ring while its chat is open.
 */
export function Shell({ place, list, compact, ora, children }: { place: Place; list?: string; compact: boolean; ora?: boolean; children: ReactNode }) {
  const page = PLACES.find((p) => p.id === place)!
  const bell = (
    <span className="relative grid h-8 w-8 place-items-center rounded-full border border-line bg-card"><Bell size={14} strokeWidth={1.5} />
      <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[9px] font-semibold text-white">5</span>
    </span>
  )
  const avatar = <span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-[11px] font-semibold text-white">DU</span>
  return (
    <div className="relative h-full overflow-hidden">
      <div className="flex h-full flex-col">
        {compact ? (
          <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-line bg-card px-4">
            <Logo size={12} />
            <div className="flex items-center gap-2.5">{bell}{avatar}</div>
          </div>
        ) : (
          <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-line bg-card px-4">
            <div className="flex items-center gap-2 text-[13px]">
              <Logo mark size={14} /><span className="text-ink3">/</span>
              {list ? <><span className="font-medium text-ink2">{page.name}</span><span className="text-ink3">/</span><span className="font-medium">{list}</span></> : <span className="font-medium">{page.name}</span>}
            </div>
            <div className="flex items-center gap-2 text-[12px]">
              <span className="px-1 text-ink2">Feedback</span>
              <span className="flex h-8 w-[130px] items-center gap-2 rounded-full border border-line bg-card px-3 text-ink3"><Search size={13} strokeWidth={1.5} />Search...</span>
              <span className="grid h-8 w-8 place-items-center rounded-full border border-line bg-card"><CircleHelp size={14} strokeWidth={1.5} /></span>
              {bell}{avatar}
            </div>
          </div>
        )}
        <div className="flex min-h-0 flex-1">
          {!compact && (
            <div className="flex w-[44px] shrink-0 flex-col items-center gap-1 border-r border-line bg-card px-1.5 pt-3">
              {PLACES.map((p) => (
                <span key={p.id} className={cn('grid h-8 w-full place-items-center rounded-control', p.id === place ? 'bg-accent/12 text-accent' : 'text-ink2')}><p.icon size={16} strokeWidth={1.75} /></span>
              ))}
              <span className="my-1.5 h-px w-5 bg-line" />
              <span className="grid h-8 w-full place-items-center rounded-control text-ink2"><SettingsIcon size={16} strokeWidth={1.75} /></span>
            </div>
          )}
          <div className="relative min-w-0 flex-1 overflow-hidden">{children}</div>
        </div>
      </div>

      {compact && (
        <div className="absolute inset-x-3 bottom-3 z-20">
          <LiquidGlass className="mx-auto grid w-[calc(100%/1.584)] grid-cols-4 rounded-full p-[var(--gap)] [--gap:4px]">
            <TabThumb index={PLACES.findIndex((p) => p.id === place)} count={PLACES.length} />
            {PLACES.map((p) => (
              <span key={p.id} className={cn('relative z-10 flex h-[33.7px] items-center justify-center transition-colors duration-150', p.id === place ? 'text-accent' : 'text-ink2')}>
                <p.icon size={18} strokeWidth={1.75} className={cn(p.id !== place && 'dark:text-white')} />
              </span>
            ))}
          </LiquidGlass>
        </div>
      )}
      <span className={cn('absolute right-4 z-30 grid h-11 w-11 place-items-center rounded-full bg-accent shadow-glow', compact ? 'bottom-[82px]' : 'bottom-4')}>
        {ora && <span aria-hidden="true" className="assistant-ring pointer-events-none absolute -inset-[6px] rounded-full" />}
        <OraFace />
      </span>
    </div>
  )
}

/** The app's page heading: the title, a line under it, and what goes at the right. */
export function PageHeading({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-[18px] font-semibold leading-6">{title}</h3>
        {sub && <p className="mt-0.5 text-[13px] text-ink2">{sub}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  )
}

/** A card the app draws over the page: a see-through wash behind it, the card in the middle on a desktop and rising from the bottom on a phone. */
export function Modal({ compact, title, footer, children }: { compact: boolean; title: string; footer: ReactNode; children: ReactNode }) {
  return (
    <div className={cn('absolute inset-0 z-40 flex bg-scrim', compact ? 'items-end' : 'items-center justify-center')}>
      <div className={cn('flex flex-col bg-card shadow-float', compact ? 'w-full rounded-t-panel p-5' : 'w-[400px] rounded-panel p-6')}>
        <p className="text-[18px] font-medium leading-6">{title}</p>
        <div className="mt-3">{children}</div>
        <div className="mt-5 flex justify-end gap-2">{footer}</div>
      </div>
    </div>
  )
}

/** A field in a card: its name above, and its box (what is in it, and a small picture at the right if it opens something). */
export function Labelled({ label, tag, focus, className, children }: { label: string; tag?: string; focus?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <p className="label">{label}</p>
      <div data-t={tag} className={cn('mt-1.5 flex h-10 items-center justify-between gap-2 rounded-control border bg-card px-3 text-[14px] transition-shadow', focus ? 'border-accent ring-2 ring-accent/20' : 'border-line')}>{children}</div>
    </div>
  )
}

/** The app's checkbox. */
export function Box({ done, ...rest }: { done?: boolean; 'data-t'?: string }) {
  return (
    <span {...rest} className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border transition-colors duration-300', done ? 'border-accent bg-accent' : 'border-ink/30')}>
      {done && <Check size={13} strokeWidth={2.75} color="#fff" className="tick-draw" />}
    </span>
  )
}

/** The blinking line after text being typed. */
export function Caret() {
  return <span className="ml-px inline-block h-[15px] w-px translate-y-[3px] animate-pulse bg-ink" />
}

/** A button as the app draws it, in the brand blue (`h-9` for a small one, `h-10` or `h-11` for the bigger ones). */
/** Blue words with no box round them, as the app's Add event is. */
export const blueText = (height = 'h-9') => cn('inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-[13px] font-semibold text-accent', height)
export const blueButton = (height = 'h-9') => cn('inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-accent px-4 text-[13px] font-semibold text-white', height)
/** The plain button beside it (Cancel). */
export const plainButton = 'inline-flex h-10 items-center justify-center rounded-control border border-line bg-card px-4 text-[13px] font-medium'
