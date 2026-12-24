import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { useVisibleArea } from '../../hooks/useVisibleArea'
import { Button } from './Button'

export function Dialog({ title, children, onClose, footer, wide, closeButton }: {
  title: string
  children: ReactNode
  onClose: () => void
  /** The buttons along the bottom. A dialog with none closes with Escape or a click outside it. */
  footer?: ReactNode
  /** A wider card, for a dialog that shows a list. */
  wide?: boolean
  /** An X at the top right of the card, in place of a Close button in the footer. */
  closeButton?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus()
    }
  }, [onClose])
  const area = useVisibleArea()
  return (
    // The page behind a card shows through a see-through wash (dark blue in the light theme, black in the dark one), with no blur.
    <div className="fixed inset-0 z-50 grid place-items-end bg-scrim p-0 sm:place-items-center sm:p-4" style={area} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={cn('dialog-card flex w-full animate-rise flex-col rounded-t-panel bg-card p-6 shadow-float sm:rounded-panel', wide ? 'max-w-2xl' : 'max-w-md')}>
        {closeButton ? (
          <div className="flex shrink-0 items-start justify-between gap-3">
            <h2 className="text-[18px] leading-6">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close"
              className="-mr-2 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink3 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink">
              <X className="x-turn" size={16} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <h2 className="shrink-0 text-[18px] leading-6">{title}</h2>
        )}
        {/* On a short screen the middle scrolls, with the thin scroll bar, while the title and the buttons stay in view. */}
        <div className="rail-scroll -mx-1 mt-3 min-h-0 flex-1 overflow-y-auto px-1">{children}</div>
        {footer && <div className="mt-6 flex shrink-0 justify-end gap-2">{footer}</div>}
      </div>
    </div>
  )
}

export function ConfirmDialog({ title, body, confirmLabel, busy, error, onConfirm, onClose }: {
  title: string
  body: ReactNode
  confirmLabel: string
  busy?: boolean
  error?: string | null
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Dialog title={title} onClose={onClose} footer={
      <>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy} data-autofocus>{confirmLabel}</Button>
      </>
    }>
      <div className="text-ink2">{body}</div>
      {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
    </Dialog>
  )
}
