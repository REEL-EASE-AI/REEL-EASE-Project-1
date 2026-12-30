import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from '../../components/ui/DotArrows'
import { Switch } from '../../components/ui/Switch'
import { cn } from '../../lib/cn'

/**
 * The pieces the settings cards are made of, in the page's own style: a card with a small heading, and rows on hairlines with the
 * name on the left and the value or control on the right. A row whose control does not fit beside its name wraps under it.
 */

/**
 * With `collapsible` the card starts shut, as just its heading, with an arrow at the top right that opens it in full and shuts it again.
 * What is inside is not drawn while it is shut, so nothing in it can be reached by keyboard or read out.
 */
export function SettingsCard({ title, label, collapsible, children }: { title: string; label?: string; collapsible?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(!collapsible)
  const body = useId()
  return (
    <section aria-label={label ?? title} className="card p-5 sm:p-6">
      {collapsible ? (
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={body} aria-label={`${open ? 'Close' : 'Open'} ${title}`}
            className="-my-1.5 -mr-2 grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink3 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">
            <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className={cn('transition-transform duration-200 ease-calm motion-reduce:transition-none', open && 'rotate-180')} />
          </button>
        </div>
      ) : <h2 className="text-[15px] font-semibold">{title}</h2>}
      {collapsible ? (open && <div id={body}>{children}</div>) : children}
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

export function ToggleLine({ label, hint, checked, onChange, disabled, why }: {
  label: string
  hint?: ReactNode
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  /** Why the switch cannot be used, shown when the pointer rests on it, so a greyed switch is never unexplained. */
  why?: string
}) {
  return (
    <Line label={label} hint={hint}>
      <span title={disabled ? why : undefined}><Switch label={label} checked={checked} disabled={disabled} onChange={onChange} /></span>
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
