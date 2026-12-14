import { cn } from '../../lib/cn'

/** An on/off switch. It reports the change; the caller decides whether it really happened. */
export function Switch({ checked, onChange, label, disabled }: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-10 shrink-0 rounded-full transition-colors duration-150 ease-calm disabled:opacity-50', checked ? 'bg-accent' : 'bg-ink/20')}>
      <span aria-hidden="true" className={cn('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-small transition-transform duration-150 ease-calm', checked && 'translate-x-4')} />
    </button>
  )
}
