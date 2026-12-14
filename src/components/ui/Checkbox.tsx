import { cn } from '../../lib/cn'

export function Checkbox({ checked, onChange, label, disabled }: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-control transition-colors duration-150 ease-calm hover:bg-raised disabled:opacity-50"
    >
      <span className={cn('grid h-5 w-5 place-items-center rounded-[6px] border transition-colors duration-150 ease-calm',
        checked ? 'border-accent bg-accent' : 'border-ink/30 bg-card')}>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path className="check-stroke" d="M3.5 8.5l3 3 6-7" />
        </svg>
      </span>
    </button>
  )
}
