import { BookOpen, ShieldCheck, Undo2 } from 'lucide-react'
import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { AssistantMark } from '../../components/ui/AssistantMark'
import { Logo } from '../../components/ui/Logo'
import { cn } from '../../lib/cn'
import { TEAM, type Art, type Member } from './teamContent'
import './team.css'

/** How each card hangs: how far below the string its clip is, how it leans at rest, how far and how fast it sways. They differ so the row never moves as one. */
const HANG = [
  { drop: 44, tilt: -3, swing: 1.1, dur: 6.8, delay: -1.2 },
  { drop: 74, tilt: 1.2, swing: 1.5, dur: 7.6, delay: -3.4 },
  { drop: 52, tilt: -0.6, swing: 1.3, dur: 6.2, delay: -0.4 },
  { drop: 80, tilt: 1.7, swing: 1.1, dur: 8.2, delay: -4.8 },
  { drop: 40, tilt: -2.2, swing: 1.4, dur: 7.1, delay: -2.6 },
] as const

/** How far the string sags in the middle, in pixels, and how tall the box it is drawn in is. */
const SAG = 18
const STRING_H = 40
/** Where the string is at `x` (0 at its left end, 1 at its right): the same curve the line is drawn with. */
const stringY = (x: number) => 2 + 4 * SAG * x * (1 - x)

/** What is drawn on a card with no photo: a tile in one of the brand's blues, and the mark of what the card is about. */
function Portrait({ art, className }: { art: Art; className?: string }) {
  const icon = { size: 38, strokeWidth: 1.4, 'aria-hidden': true, className: 'text-accent' } as const
  let mark: ReactNode
  if (art === 'logo') mark = <Logo mark size={52} />
  else if (art === 'assistant') mark = <AssistantMark size={44} className="text-accent" aria-hidden="true" />
  else if (art === 'notebook') mark = <BookOpen {...icon} />
  else if (art === 'undo') mark = <Undo2 {...icon} />
  else mark = <ShieldCheck {...icon} />
  return (
    <div aria-hidden="true" className={cn('team-art grid place-items-center', `team-art-${art}`, className)}>
      <span className="team-tile relative z-[1] h-[84px] w-[84px]">{mark}</span>
    </div>
  )
}

function Face({ m, className }: { m: Member; className?: string }) {
  if (m.photo) return <img src={m.photo} alt="" aria-hidden="true" draggable={false} className={cn('team-art object-cover', className)} />
  return <Portrait art={m.art} className={className} />
}

/**
 * One card on its clip. It sways, leans towards the pointer and shines where the pointer is. It is a picture to look at: nothing on it
 * can be pressed, so a click does nothing.
 */
function Card({ m, i, count }: { m: Member; i: number; count: number }) {
  const hang = HANG[i % HANG.length]!
  const root = useRef<HTMLDivElement>(null)
  const y = stringY((i + 0.5) / count)

  const calm = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const lean = (e: PointerEvent<HTMLDivElement>) => {
    const el = root.current
    if (!el || e.pointerType === 'touch' || calm()) return
    const r = e.currentTarget.getBoundingClientRect()
    const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    const set = (k: string, v: string) => el.style.setProperty(k, v)
    set('--mx', `${(px * 100).toFixed(1)}%`); set('--my', `${(py * 100).toFixed(1)}%`)
    set('--bx', `${(px * 100).toFixed(1)}%`); set('--by', `${(py * 100).toFixed(1)}%`)
    set('--ry', `${((px - 0.5) * 12).toFixed(2)}deg`); set('--rx', `${((0.5 - py) * 10).toFixed(2)}deg`)
  }
  const rest = () => {
    const el = root.current
    if (!el) return
    for (const k of ['--rx', '--ry']) el.style.setProperty(k, '0deg')
  }

  const style = {
    '--i': i, '--tilt': `${hang.tilt}deg`, '--swing': `${hang.swing}deg`, '--dur': `${hang.dur}s`, '--delay': `${hang.delay}s`,
  } as CSSProperties

  return (
    <li className="team-slot relative mx-auto w-full max-w-[196px]" style={{ ...style, paddingTop: y }}>
      {/* The pin on the string, and the thread down to the clip. */}
      <span aria-hidden="true" className="absolute left-1/2 z-[2] h-[7px] w-[7px] -translate-x-1/2 rounded-full bg-ink3" style={{ top: y - 3 }} />
      <span aria-hidden="true" className="absolute left-1/2 w-px -translate-x-1/2 bg-ink3/70" style={{ top: y, height: hang.drop + 4 }} />
      <div ref={root} className="team-card team-hang mx-auto h-[330px] w-full" style={{ marginTop: hang.drop }}>
        <span aria-hidden="true" className="team-clip absolute -top-[11px] left-1/2 z-[3] h-[16px] w-[18px] -translate-x-1/2 rounded-[5px]" />
        <div className="team-tilt" onPointerMove={lean} onPointerLeave={rest}>
          <div className="team-face team-front flex flex-col p-3">
            <Face m={m} className="h-[158px] w-full shrink-0" />
            <h2 className="mt-3.5 text-[18px] font-medium leading-[1.15] tracking-[-0.01em]">{m.name}</h2>
            <p className="mt-1 text-[12px] leading-4 text-ink2">{m.role}</p>
            <p className="mt-auto border-t border-line pt-3 text-[12px] leading-[17px] text-ink2">{m.about}</p>
            <span aria-hidden="true" className="team-sheen" />
          </div>
        </div>
      </div>
    </li>
  )
}

/**
 * The row of cards hanging from a string. Below the width where they fit in a row the whole row slides sideways, string and all, so the
 * picture is the same on a phone.
 */
export function HangingCards() {
  return (
    <div className="slim-scroll -mx-5 overflow-x-auto px-5 pb-10 pt-4 sm:-mx-8 sm:px-8 lg:overflow-visible">
      <div className="relative mx-auto min-w-[980px] max-w-[1100px]">
        <svg aria-hidden="true" viewBox={`0 0 1000 ${STRING_H}`} preserveAspectRatio="none" className="absolute inset-x-0 top-0 w-full overflow-visible" style={{ height: STRING_H }}>
          <path d={`M0 2 Q500 ${2 + 2 * SAG} 1000 2`} fill="none" stroke="currentColor" strokeWidth="1.25" vectorEffect="non-scaling-stroke" className="text-ink3/80" />
        </svg>
        <ul aria-label="The team" className="grid gap-5" style={{ gridTemplateColumns: `repeat(${TEAM.length}, minmax(0, 1fr))` }}>
          {TEAM.map((m, i) => <Card key={m.id} m={m} i={i} count={TEAM.length} />)}
        </ul>
      </div>
    </div>
  )
}
