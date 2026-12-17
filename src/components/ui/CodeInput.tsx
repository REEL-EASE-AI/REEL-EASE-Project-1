import { useState, type CSSProperties, type InputHTMLAttributes, type Ref } from 'react'
import { cn } from '../../lib/cn'

/** What the row of digits is doing: waiting for typing, being checked, accepted, or sliding together into one seal. */
export type CodeState = 'idle' | 'checking' | 'ok' | 'merge'

/**
 * A code typed one digit per box. Underneath it is one ordinary input, so typing, pasting a whole code,
 * the phone's "code from messages" suggestion and screen readers all work the way they do for any field.
 */
export function CodeInput({ value, onChange, length = 6, state = 'idle', invalid, label, inputRef, ...rest }: {
  value: string
  onChange: (next: string) => void
  length?: number
  state?: CodeState
  invalid?: boolean
  label: string
  inputRef?: Ref<HTMLInputElement>
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'maxLength' | 'readOnly'>) {
  const [focused, setFocused] = useState(false)
  const locked = state !== 'idle'
  const active = Math.min(value.length, length - 1)
  const green = state === 'ok' || state === 'merge'

  return (
    <div className="relative mx-auto w-fit [--pitch:48px] sm:[--pitch:52px]">
      <div className={cn('rounded-[20px] border p-2 transition-[border-color] duration-300',
          state === 'checking' || state === 'ok' ? 'otp-beam border-line' : 'border-transparent',
          invalid && 'otp-shake')}>
        <div aria-hidden="true" className="flex gap-2">
          {Array.from({ length }, (_, i) => {
            const digit = value[i]
            const isActive = focused && !locked && !invalid && i === active
            return (
              <div key={i} style={{ '--i': i } as CSSProperties}
                className={cn('grid h-12 w-10 place-items-center rounded-control border bg-raised text-[22px] font-semibold tabular-nums transition-[border-color,box-shadow,background-color] duration-200 sm:w-11',
                  invalid ? 'border-danger bg-danger/5'
                    : isActive ? 'border-accent'
                      : green ? 'border-[#1f9d55]/60'
                        : digit ? 'border-ink/20' : 'border-line',
                  state === 'merge' && 'otp-merge')}>
                {digit
                  ? <span key={`${i}-${digit}`} className={cn(state === 'idle' && 'otp-pop', state === 'checking' && 'otp-wave')}>{digit}</span>
                  : isActive ? <span className="otp-caret h-6 w-0.5 rounded-full bg-accent" /> : null}
              </div>
            )
          })}
        </div>
      </div>
      <input
        {...rest}
        ref={inputRef}
        value={value}
        readOnly={locked}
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
