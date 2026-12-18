import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from './Button'

export function Dialog({ title, children, onClose, footer }: {
  title: string
  children: ReactNode
  onClose: () => void
  footer: ReactNode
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
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-ink/30 p-0 sm:place-items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className="flex max-h-[90dvh] w-full max-w-md animate-rise flex-col rounded-t-panel bg-card p-6 shadow-float sm:max-h-[calc(100dvh-2rem)] sm:rounded-panel">
        <h2 className="shrink-0 text-[18px] leading-6">{title}</h2>
        {/* On a short screen the middle scrolls, with a scrollbar you can see, while the title and the buttons stay in view. */}
        <div className="slim-scroll -mx-1 mt-3 min-h-0 flex-1 overflow-y-auto px-1">{children}</div>
        <div className="mt-6 flex shrink-0 justify-end gap-2">{footer}</div>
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
