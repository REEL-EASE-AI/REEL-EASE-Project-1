import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '../../lib/cn'
import { prefersStill, useInView } from './demo/engine'
import { OraScene, ProductivityScene, ScheduleScene, TasksScene, type SceneProps } from './demo/scenes'
import { Heading } from './sections'
import { reveal } from './styles'

const TABS: Array<{ id: string; label: string; Scene: (props: SceneProps) => JSX.Element; about: string }> = [
  { id: 'tasks', label: 'My Tasks', Scene: TasksScene, about: 'My Tasks: pick a list, press the plus, fill in the task and press Add task. Tick a task when it is done and the counts change.' },
  { id: 'schedule', label: 'My Schedule', Scene: ScheduleScene, about: 'My Schedule: press Add event, give it a title and a time, and it appears on its day.' },
  { id: 'ora', label: 'Taskflo AI (ORA)', Scene: OraScene, about: 'Taskflo AI (ORA): ask it to plan your day and the time blocks appear at once. Say undo within 30 seconds and it puts everything back.' },
  { id: 'productivity', label: 'Productivity', Scene: ProductivityScene, about: 'Productivity: how many tasks are done, open and overdue, and a chart of the tasks added, completed and deleted in the last week, two weeks or month.' },
]

/**
 * How the app works, shown on the app's own screens: a tab for each place, and under it a drawing of that page that plays itself (a
 * pointer clicks and types, and the page changes). It plays while it is on screen, and shows a finished picture instead when the
 * person has asked their device for less motion.
 */
export function HowItWorks() {
  const [at, setAt] = useState(0)
  const base = useId()
  const tabs = useRef<Array<HTMLButtonElement | null>>([])
  const panel = useRef<HTMLDivElement>(null)
  const visible = useInView(panel)
  const still = useMemo(prefersStill, [])
  const t = TABS[at]!

  const move = (e: KeyboardEvent, i: number) => {
    const next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1
    if (next < 0) return
    e.preventDefault()
    setAt(next)
    tabs.current[next]?.focus()
  }

  return (
    <section id="how-it-works" aria-label="How it works" {...reveal(0)} className="mx-auto max-w-[1200px] scroll-mt-16 px-5 pb-24 sm:px-8">
      <Heading first="One dashboard for the day" second="lists, schedule and Taskflo AI (ORA)" />
      <div role="tablist" aria-label="Parts of the dashboard" className="mt-8 flex flex-wrap gap-2">
        {TABS.map((tab, i) => (
          <button key={tab.id} ref={(el) => { tabs.current[i] = el }} id={`${base}-tab-${tab.id}`} role="tab" type="button" aria-selected={i === at} aria-controls={`${base}-panel`}
            tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)} onKeyDown={(e) => move(e, i)}
            className={cn('inline-flex h-10 items-center rounded-full border px-5 text-[14px] transition-colors', i === at ? 'border-ink bg-card text-ink' : 'border-ink/[0.16] text-ink2 hover:border-ink/40 hover:text-ink')}>
            {tab.label}
          </button>
        ))}
      </div>
      <div ref={panel} id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-tab-${t.id}`} className="mt-6">
        <p className="sr-only">{t.about}</p>
        <t.Scene key={t.id} play={visible} still={still} />
      </div>
    </section>
  )
}
