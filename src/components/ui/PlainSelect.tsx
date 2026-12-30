import { ChevronDown } from './DotArrows'
import type { SelectHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

/**
 * A drop-down in the plain, classic way: a white box (#161a23 in the dark theme) with a thin line round it, small corners, ordinary words and a small arrow at the right
 * (the same on every browser, in place of the browser's own arrow). It is still the browser's own list underneath, so it works with a keyboard, a
 * screen reader and a phone's wheel. `className` is for where the box sits (its width in a row), not for how it looks.
 */
export function PlainSelect({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={cn('relative inline-flex min-w-0', className)}>
      <select {...rest}
        className="h-9 w-full min-w-0 cursor-pointer appearance-none rounded-lg border border-line bg-card pl-3 pr-8 text-[14px] font-normal text-ink transition-colors duration-150 ease-calm hover:border-ink/25 dark:bg-[#161a23]">
        {children}
      </select>
      <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink3" />
    </span>
  )
}
