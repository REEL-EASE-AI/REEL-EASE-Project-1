import { useState, type InputHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

/**
 * A code typed one digit per box. Underneath it is one ordinary input, so typing, pasting a whole code,
 * the phone's "code from messages" suggestion and screen readers all work the way they do for any field.
 */
export function CodeInput({ value, onChange, length = 6, invalid, label, ...rest }: {
  value: string
  onChange: (next: string) => void
  length?: number
  invalid?: boolean
  label: string
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'maxLength'>) {
  const [focused, setFocused] = useState(false)
  const active = Math.min(value.length, length - 1)
  return (
    <div className="relative mx-auto w-fit">
      <div aria-hidden="true" className="flex gap-2">
        {Array.from({ length }, (_, i) => (
          <div key={i} className={cn(
            'grid h-12 w-10 place-items-center rounded-control border bg-card text-[22px] font-semibold tabular-nums transition-colors duration-150 ease-calm sm:w-11',
            invalid ? 'border-danger' : focused && i === active ? 'border-accent' : 'border-line',
          )}>{value[i] ?? ''}</div>
        ))}
      </div>
      <input
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, length))}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e) }}
        onBlur={(e) => { setFocused(false); rest.onBlur?.(e) }}
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={length}
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
      />
    </div>
  )
}
