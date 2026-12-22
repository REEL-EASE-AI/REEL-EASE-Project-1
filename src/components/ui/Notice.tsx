import { AlertCircle, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

/** A message to the person (a warning, or something they should know): just its text, in colour, with a small icon. It has no box round it. */
export function Notice({ tone = 'info', children, action }: { tone?: 'info' | 'error'; children: ReactNode; action?: ReactNode }) {
  const Icon = tone === 'error' ? AlertCircle : Info
  return (
    <div role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex items-start gap-2 text-[13px] leading-5', tone === 'error' ? 'text-danger' : 'text-ink2')}>
      <Icon size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  )
}
