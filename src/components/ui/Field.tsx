import { forwardRef, useId, type InputHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string | null
  hint?: string
}

export const Field = forwardRef<HTMLInputElement, Props>(function Field({ label, error, hint, className, id, ...rest }, ref) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <div className="space-y-1.5">
      <label htmlFor={fid} className="label block">{label}</label>
      <input
        ref={ref}
        id={fid}
        aria-invalid={!!error}
        aria-describedby={error ? `${fid}-err` : hint ? `${fid}-hint` : undefined}
        className={cn(
          'h-10 w-full rounded-control border bg-card px-3 text-[14px] text-ink placeholder:text-ink3 transition-colors duration-150 ease-calm hover:border-ink/25',
          error ? 'border-danger' : 'border-line', className,
        )}
        {...rest}
      />
      {error ? <p id={`${fid}-err`} role="alert" className="text-[13px] text-danger">{error}</p>
        : hint ? <p id={`${fid}-hint`} className="text-[12px] text-ink3">{hint}</p> : null}
    </div>
  )
})
