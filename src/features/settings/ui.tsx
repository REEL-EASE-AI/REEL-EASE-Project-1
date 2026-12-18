import type { ReactNode } from 'react'
import { Switch } from '../../components/ui/Switch'
import { cn } from '../../lib/cn'
import { Pill } from '../ora/ui'

/**
 * The pieces the settings cards are made of, in the page's own style: a card with a small heading, and rows on hairlines with the
 * name on the left and the value or control on the right. A row whose control does not fit beside its name wraps under it.
 */

export function SettingsCard({ title, label, children }: { title: string; label?: string; children: ReactNode }) {
  return (
    <section aria-label={label ?? title} className="card p-5 sm:p-6">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {children}
    </section>
  )
}

/** A smaller heading inside a card, for a second group of rows. */
export function Subheading({ children }: { children: ReactNode }) {
  return <h3 className="mt-5 text-[13px] font-medium text-ink2">{children}</h3>
}

export const Lines = ({ children }: { children: ReactNode }) => <ul className="ruled mt-2 text-[14px]">{children}</ul>

export function Line({ label, hint, note, children, stacked }: {
  label: string
  hint?: ReactNode
  /** Something to say about the state of this row, in the accent colour (such as "Saved"). */
  note?: ReactNode
  children?: ReactNode
  /** Put the control under the text, full width. */
  stacked?: boolean
}) {
  return (
    <li className="py-3">
      <div className={cn('gap-x-3 gap-y-2', stacked ? 'block' : 'flex flex-wrap items-center justify-between')}>
        <div className={cn('min-w-0', !stacked && 'flex-1 basis-40')}>
          <p>{label}</p>
          {hint && <p className="meta mt-0.5">{hint}</p>}
          {note && <p role="status" className="mt-0.5 text-[12px] leading-4 text-accent">{note}</p>}
        </div>
        {children != null && <div className={cn(stacked ? 'mt-3' : 'flex shrink-0 items-center gap-2')}>{children}</div>}
      </div>
    </li>
  )
}

export function ToggleLine({ label, hint, checked, onChange, disabled }: {
  label: string
  hint?: ReactNode
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}) {
  return (
    <Line label={label} hint={hint}>
      <Switch label={label} checked={checked} disabled={disabled} onChange={onChange} />
    </Line>
  )
}

export function SelectLine<T extends string>({ label, hint, value, options, onChange }: {
  label: string
  hint?: ReactNode
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onChange: (next: T) => void
}) {
  return (
    <Line label={label} hint={hint}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}
        className="h-9 max-w-[11.5rem] rounded-control border border-line bg-card px-2.5 text-[13px] text-ink transition-colors duration-150 ease-calm hover:border-ink/25">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Line>
  )
}

/** Something this version cannot do, said as plainly as a setting that can be changed: with the reason, and no switch to pretend. */
export function UnavailableLine({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Line label={title} hint={children}>
      <Pill>Not available</Pill>
    </Line>
  )
}
