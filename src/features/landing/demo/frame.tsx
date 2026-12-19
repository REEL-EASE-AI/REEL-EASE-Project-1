import { Bell, CalendarDays, Check, ChartNoAxesColumn, LayoutGrid, ListChecks, Search, Settings, type LucideIcon } from 'lucide-react'
import { useRef, type ReactNode, type RefObject } from 'react'
import { Logo } from '../../../components/ui/Logo'
import { cn } from '../../../lib/cn'
import { Pointer, useWidth, type PointerState } from './engine'

/** The size the drawing is made at, and the size it is made at for a narrow screen. It is then scaled to the width it has. */
const WIDE = { w: 880, h: 500 }
const NARROW = { w: 520, h: 560 }
/** Below this width (of the window) the drawing is the narrow one. */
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

/** The bar along the top of the app: the logo and the page, then feedback, search, notifications and the account. */
export function AppBar({ page, compact }: { page: string; compact: boolean }) {
  return (
    <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-line bg-card px-4">
      <div className="flex items-center gap-2 text-[13px]">
        <Logo mark size={12} /><span className="text-ink3">/</span><span className="font-medium">{page}</span>
      </div>
      <div className="flex items-center gap-3 text-[12px]">
        {!compact && <span className="text-ink2">Feedback</span>}
        {!compact && (
          <span className="flex h-8 w-[130px] items-center gap-2 rounded-full border border-line px-3 text-ink3"><Search size={13} strokeWidth={1.5} />Search…</span>
        )}
        <span className="relative grid h-8 w-8 place-items-center rounded-full border border-line"><Bell size={14} strokeWidth={1.5} />
          <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[9px] font-semibold text-white">5</span>
        </span>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-[11px] font-semibold text-white">DU</span>
      </div>
    </div>
  )
}

const RAIL: Array<[string, LucideIcon]> = [['dashboard', LayoutGrid], ['tasks', ListChecks], ['schedule', CalendarDays], ['productivity', ChartNoAxesColumn]]

/** The slim column of icons down the left of the app. */
export function SideRail({ active }: { active: string }) {
  return (
    <div className="flex w-[46px] shrink-0 flex-col items-center gap-5 border-r border-line bg-card pt-5">
      {RAIL.map(([id, Icon]) => <Icon key={id} size={17} strokeWidth={1.5} className={id === active ? 'text-accent' : 'text-ink2'} />)}
      <span className="h-px w-5 bg-line" />
      <Settings size={17} strokeWidth={1.5} className="text-ink2" />
    </div>
  )
}

/** The app's checkbox. */
export function Box({ done, ...rest }: { done?: boolean; 'data-t'?: string }) {
  return (
    <span {...rest} className={cn('grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[6px] border transition-colors duration-300', done ? 'border-accent bg-accent' : 'border-ink/30')}>
      {done && <Check size={12} strokeWidth={2.75} color="#fff" />}
    </span>
  )
}

/** The blinking line after text being typed. */
export function Caret() {
  return <span className="ml-px inline-block h-[15px] w-px translate-y-[3px] animate-pulse bg-ink" />
}

/** A button as the app draws it, in the brand blue. */
export const BLUE_BUTTON = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-control bg-accent px-4 text-[13px] font-semibold text-white'
