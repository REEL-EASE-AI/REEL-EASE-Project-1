import { Eye, EyeOff } from 'lucide-react'
import { forwardRef, useEffect, useId, useState, type InputHTMLAttributes, type KeyboardEvent } from 'react'
import { cn } from '../../lib/cn'

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string | null
  hint?: string
}

export const Field = forwardRef<HTMLInputElement, Props>(function Field({ label, error, hint, className, id, type, ...rest }, ref) {
  const auto = useId()
  const fid = id ?? auto
  // A password box has an eye at its right end. The password shows only while the eye is held down (a press, a finger, or Space or
  // Enter on the keyboard) and hides the moment it is let go, wherever the pointer is by then. Every password box in the app is this one.
  const isPassword = type === 'password'
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!shown) return
    const hide = () => setShown(false)
    window.addEventListener('pointerup', hide)
    window.addEventListener('pointercancel', hide)
    window.addEventListener('blur', hide)
    return () => { window.removeEventListener('pointerup', hide); window.removeEventListener('pointercancel', hide); window.removeEventListener('blur', hide) }
  }, [shown])
  const isHoldKey = (e: KeyboardEvent) => e.key === ' ' || e.key === 'Enter'
  return (
    <div className="space-y-1.5">
      <label htmlFor={fid} className="label block">{label}</label>
      <div className="relative">
        <input
          ref={ref}
          id={fid}
          type={isPassword && shown ? 'text' : type}
          aria-invalid={!!error}
          aria-describedby={error ? `${fid}-err` : hint ? `${fid}-hint` : undefined}
          className={cn(
            'h-10 w-full rounded-control border bg-card px-3 text-[14px] text-ink placeholder:text-ink3 transition-colors duration-150 ease-calm hover:border-ink/25',
            // The browser draws its own eye in a password box (Edge); ours replaces it, so there are never two.
            isPassword && 'pr-10 [&::-ms-reveal]:hidden [&::-ms-clear]:hidden',
            error ? 'border-danger' : 'border-line', className,
          )}
          {...rest}
        />
        {isPassword && (
          <button type="button" disabled={rest.disabled}
            onPointerDown={(e) => { if (e.button > 0) return; setShown(true) }}
            onKeyDown={(e) => { if (isHoldKey(e) && !e.repeat) { e.preventDefault(); setShown(true) } }}
            onKeyUp={(e) => { if (isHoldKey(e)) setShown(false) }}
            onBlur={() => setShown(false)}
            // Pressing it must not take the cursor out of the box, and a long press on a phone must not open a menu.
            onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}
            aria-label={`Show ${label.toLowerCase()}`}
            className="touch-none select-none absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-control text-ink3 transition-colors duration-150 ease-calm hover:text-ink focus-visible:text-ink disabled:cursor-not-allowed disabled:opacity-50">
            {/* The picture says what the box shows now: a crossed eye while the password is hidden, an open eye while it is showing. */}
            {shown ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
          </button>
        )}
      </div>
      {error ? <p id={`${fid}-err`} role="alert" className="text-[13px] text-danger">{error}</p>
        : hint ? <p id={`${fid}-hint`} className="text-[12px] text-ink3">{hint}</p> : null}
    </div>
  )
})
