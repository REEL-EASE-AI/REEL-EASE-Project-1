import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerText'
type Size = 'sm' | 'md' | 'lg'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
}

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover disabled:bg-accent/50',
  secondary: 'bg-card text-ink border border-line hover:bg-raised',
  ghost: 'text-ink2 hover:bg-raised hover:text-ink',
  danger: 'bg-danger text-white hover:bg-red-700 disabled:opacity-60',
  /** Red words with no box round them, for taking something away that has nothing else to confirm it. */
  dangerText: 'text-danger hover:underline disabled:opacity-40 disabled:hover:no-underline',
}
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px]',
  md: 'h-10 px-4 text-[14px]',
  lg: 'h-12 px-5 text-[15px]',
}

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'primary', size = 'md', className, type = 'button', ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-control font-medium transition-colors duration-150 ease-calm active:scale-[0.98] disabled:cursor-not-allowed',
        variants[variant], sizes[size], className,
      )}
      {...rest}
    />
  )
})
