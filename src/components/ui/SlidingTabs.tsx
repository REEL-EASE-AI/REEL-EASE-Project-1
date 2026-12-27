import { useEffect, useState } from 'react'
import { cn } from '../../lib/cn'

/** The classes for two, three or four equal columns: the track's columns, and the width of one column less the track's padding (a container one column wide). */
const COLUMNS: Record<number, { track: string; pill: string }> = {
  2: { track: 'grid-cols-2', pill: 'w-[calc((100%-0.5rem)/2)]' },
  3: { track: 'grid-cols-3', pill: 'w-[calc((100%-0.5rem)/3)]' },
  4: { track: 'grid-cols-4', pill: 'w-[calc((100%-0.5rem)/4)]' },
}

/**
 * A track of equal columns, one word in each, and one blue container behind the chosen word. Choosing another slides the container to its column.
 * The columns are equal, so the container needs no measuring: it is one column wide and moves by whole columns. It does not slide in on the first
 * show, and not at all for someone who has asked for less motion.
 */
export function SlidingTabs<T extends string>({ label, items, value, onChange, className }: {
  /** The name of the group, for a screen reader. */
  label: string
  items: ReadonlyArray<readonly [T, string]>
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  const cols = COLUMNS[items.length]!
  const index = Math.max(0, items.findIndex(([id]) => id === value))
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div className={cn('relative grid rounded-full bg-raised p-1 text-[13px]', cols.track, className)} role="group" aria-label={label}>
      <span aria-hidden="true" data-testid="tabs-pill"
        className={cn('pointer-events-none absolute inset-y-1 left-1 rounded-full bg-accent shadow-small motion-reduce:transition-none', cols.pill, ready && 'transition-transform duration-300 ease-calm')}
        style={{ transform: `translateX(${index * 100}%)` }} />
      {items.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
          className={cn('relative h-8 rounded-full transition-colors duration-150 ease-calm', value === id ? 'font-semibold text-white' : 'text-ink3 hover:text-ink')}>{text}</button>
      ))}
    </div>
  )
}
