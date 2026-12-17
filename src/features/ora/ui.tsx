import { createContext, useContext, useId, type ReactNode } from 'react'
import { Switch } from '../../components/ui/Switch'
import { cn } from '../../lib/cn'
import { Knob } from './Knob'
import type { OraAccount, OraDevice } from './oraSettings'
import type { MicPermission } from './useMic'

// ---------------------------------------------------------------------------------------------------------------------
// What every section can reach
// ---------------------------------------------------------------------------------------------------------------------

export interface OraCtx {
  account: OraAccount
  /** Saves a change to the account's settings. Resolves true once storage confirmed it; false (and the page shows why) if not. */
  save(patch: Partial<OraAccount>): Promise<boolean>
  device: OraDevice
  setDevice(patch: Partial<OraDevice>): void
}
export const OraContext = createContext<OraCtx | null>(null)
export function useOra(): OraCtx {
  const v = useContext(OraContext)
  if (!v) throw new Error('useOra must be used inside the ORA settings page')
  return v
}

// ---------------------------------------------------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------------------------------------------------

/** One card of related settings. With no title it is just the rows, and `label` names the card for screen readers. */
export function Group({ title, intro, children, label }: { title?: string; intro?: ReactNode; children: ReactNode; label?: string }) {
  return (
    <section aria-label={label ?? title} className="card p-5 sm:p-6">
      {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
      {title && intro && <p className="mt-1 text-[13px] leading-5 text-ink2">{intro}</p>}
      <div className={title ? 'mt-2' : undefined}>{children}</div>
    </section>
  )
}

/** Rows inside a group, separated by thin lines. */
export const Rows = ({ children }: { children: ReactNode }) => <div className="ruled">{children}</div>

/** A label and its explanation on the left, and the control on the right (under it on a narrow screen). */
export function Row({ label, hint, children, stacked, center, note }: {
  label: string
  hint?: ReactNode
  children?: ReactNode
  /** Put the control under the text, full width (for long controls such as a list or a slider with a value). */
  stacked?: boolean
  /** Line the text up with the middle of a tall control (a knob) instead of its top. */
  center?: boolean
  /** Something to say about the current state of this setting, in the accent colour. */
  note?: ReactNode
}) {
  return (
    <div className={cn('py-3.5', stacked ? 'block' : cn('flex flex-col gap-2.5 sm:flex-row sm:justify-between sm:gap-6', center ? 'sm:items-center' : 'sm:items-start'))}>
      <div className="min-w-0 sm:max-w-[28rem]">
        <p className="text-[14px] leading-5">{label}</p>
        {hint && <p className="meta mt-1 !leading-[18px]">{hint}</p>}
        {note && <p role="status" className="mt-1 text-[13px] leading-5 text-accent">{note}</p>}
      </div>
      {children != null && <div className={cn(stacked ? 'mt-3' : 'flex shrink-0 items-center sm:justify-end')}>{children}</div>}
    </div>
  )
}

export function SwitchRow({ label, hint, checked, onChange, disabled, note }: {
  label: string
  hint?: ReactNode
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  note?: ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div className="min-w-0 sm:max-w-[28rem]">
        <p className="text-[14px] leading-5">{label}</p>
        {hint && <p className="meta mt-1 !leading-[18px]">{hint}</p>}
        {note && <p role="status" className="mt-1 text-[13px] leading-5 text-accent">{note}</p>}
      </div>
      <Switch label={label} checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  )
}

const SELECT_BASE = 'h-10 max-w-full rounded-control border border-line bg-card px-3 text-[14px] text-ink transition-colors duration-150 ease-calm hover:border-ink/25 disabled:opacity-50'
/** As wide as its longest choice, and never narrower than 11rem. */
export const SELECT_CLASS = `${SELECT_BASE} w-full sm:w-auto sm:min-w-[11rem]`
/** Exactly 11rem, so a group of selects line up as boxes of one size. */
const SELECT_FIXED = `${SELECT_BASE} w-full sm:w-44`

export function SelectRow<T extends string | number>({ label, hint, value, options, onChange, disabled, note, sameSize }: {
  label: string
  hint?: ReactNode
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onChange: (next: T) => void
  disabled?: boolean
  note?: ReactNode
  /** Draw the box at exactly the standard width (11rem), however long its choices are, so a group of them match. */
  sameSize?: boolean
}) {
  return (
    <Row label={label} hint={hint} note={note}>
      <select aria-label={label} value={String(value)} disabled={disabled} className={sameSize ? SELECT_FIXED : SELECT_CLASS}
        onChange={(e) => { const o = options.find((x) => String(x.value) === e.target.value); if (o) onChange(o.value) }}>
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
    </Row>
  )
}

/** A setting turned with a knob, with its value written beside it. */
export function KnobRow({ label, hint, value, min, max, step, format, onChange, disabled }: {
  label: string
  hint?: ReactNode
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  onChange: (next: number) => void
  disabled?: boolean
}) {
  return (
    <Row label={label} hint={hint} center>
      <div className="flex items-center gap-3">
        <Knob label={label} value={value} min={min} max={max} step={step} format={format} onChange={onChange} disabled={disabled} />
        <span aria-hidden="true" className="w-12 shrink-0 text-right text-[13px] tabular-nums text-ink2">{format(value)}</span>
      </div>
    </Row>
  )
}

/** A few big choices to pick one of, each with a line of explanation. */
export function RadioCards<T extends string | number>({ label, value, options, onChange, disabled }: {
  label: string
  value: T
  options: ReadonlyArray<{ value: T; title: string; text: string; locked?: boolean; tag?: string }>
  onChange: (next: T) => void
  disabled?: boolean
}) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2.5">
      {options.map((o) => {
        const on = o.value === value
        return (
          <label key={String(o.value)}
            className={cn('flex cursor-pointer items-start gap-3 rounded-control border p-3.5 transition-colors duration-150 ease-calm',
              on ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised',
              (disabled || o.locked) && 'cursor-not-allowed opacity-60')}>
            <input type="radio" name={name} className="mt-1 accent-[rgb(var(--accent))]" checked={on} disabled={disabled || o.locked}
              onChange={() => onChange(o.value)} />
            <span className="min-w-0">
              <span className="block text-[14px] font-medium leading-5">{o.title}{o.tag && <span className="ml-2 text-[12px] font-normal text-ink3">{o.tag}</span>}</span>
              <span className="mt-0.5 block text-[13px] leading-5 text-ink2">{o.text}</span>
            </span>
          </label>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------------------------------------------------

export type Tone = 'ok' | 'warn' | 'off'
const TONES: Record<Tone, string> = {
  ok: 'border-accent/30 bg-accent-soft text-accent',
  warn: 'border-danger/30 bg-danger/10 text-danger',
  off: 'border-line bg-raised text-ink2',
}
export function Pill({ tone = 'off', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12px] font-medium leading-5', TONES[tone])}>{children}</span>
}

/** What the browser says about microphone access, as plain text (red when it is blocked, so a problem still stands out). */
export function PermissionText({ permission, supported = true }: { permission: MicPermission; supported?: boolean }) {
  if (!supported) return <span className="text-danger">This browser cannot open a microphone</span>
  if (permission === 'granted') return <>Allowed</>
  if (permission === 'denied') return <span className="text-danger">Blocked</span>
  if (permission === 'prompt') return <>Not asked yet</>
  return <>Unknown: this browser does not say</>
}

/** A thing the specification asks for that this app does not do, said plainly, with the reason, instead of a switch that does nothing. */
export function NotAvailable({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div className="min-w-0 sm:max-w-[30rem]">
        <p className="text-[14px] leading-5 text-ink2">{title}</p>
        <p className="meta mt-1 !leading-[18px]">{children}</p>
      </div>
      <Pill>Not available</Pill>
    </div>
  )
}

/** Plain facts as a list: name on the left, value on the right. */
export function Facts({ items }: { items: Array<{ name: string; value: ReactNode }> }) {
  return (
    <dl className="ruled text-[14px]">
      {items.map((f) => (
        <div key={f.name} className="flex flex-col gap-0.5 py-3 sm:flex-row sm:justify-between sm:gap-6">
          <dt className="text-ink2">{f.name}</dt>
          <dd className="min-w-0 break-words sm:text-right">{f.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A short list of facts with a tick or a cross, such as what ORA always does and what it can never do. */
export function Checklist({ items, kind }: { items: string[]; kind: 'always' | 'never' }) {
  return (
    <ul className="grid gap-2 text-[14px] leading-5">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-2.5">
          <span aria-hidden="true" className={cn('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-bold', kind === 'always' ? 'bg-accent-soft text-accent' : 'bg-ink/10 text-ink2')}>
            {kind === 'always' ? '✓' : '✕'}
          </span>
          <span>{t}</span>
        </li>
      ))}
    </ul>
  )
}
