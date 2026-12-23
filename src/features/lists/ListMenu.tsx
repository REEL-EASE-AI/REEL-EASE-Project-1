import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Ellipsis, Pencil, Plus, Trash2, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

function Item({ icon: Icon, label, onChoose, danger }: { icon: LucideIcon; label: string; onChoose: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onChoose}
      className={cn('flex h-10 w-full items-center gap-3 rounded-control px-3 text-left text-[14px] transition-colors duration-150 ease-calm focus:outline-none',
        danger ? 'text-danger hover:bg-danger/10 focus-visible:bg-danger/10' : 'text-ink hover:bg-raised focus-visible:bg-raised')}>
      <Icon size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />{label}
    </button>
  )
}

/**
 * The three dots beside the lists. They open a small card with what can be done with the list that is open, each with its picture and its
 * name: Add task, Rename and Delete (the last two only when a list is open, not with All lists). The card is drawn over the page, not inside
 * the bar, so the bar's row that slides sideways cannot cut it off.
 */
export function ListMenu({ canEdit, onAdd, onRename, onDelete }: { canEdit: boolean; onAdd: () => void; onRename: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState({ top: 0, right: 0 })
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  const close = (restoreFocus: boolean) => { setOpen(false); if (restoreFocus) button.current?.focus() }
  const show = () => {
    const r = button.current!.getBoundingClientRect()
    setAt({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) })
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node
      if (!menu.current?.contains(n) && !button.current?.contains(n)) setOpen(false)
    }
    const away = () => setOpen(false) // the card does not follow a page that moves under it
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('scroll', away, true)
    window.addEventListener('resize', away)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', away, true)
      window.removeEventListener('resize', away)
    }
  }, [open])

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(true); return }
    if (e.key === 'Tab') { close(false); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }

  const choose = (action: () => void) => () => { close(false); action() }

  return (
    <>
      <button ref={button} type="button" onClick={() => (open ? close(false) : show())} aria-label="List options" aria-haspopup="menu" aria-expanded={open}
        className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink', open && 'bg-raised text-ink')}>
        <Ellipsis size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div ref={menu} role="menu" aria-label="List options" onKeyDown={onKey} style={{ top: at.top, right: at.right }}
          className="fixed z-40 w-52 animate-rise rounded-card border border-line bg-card p-1.5 shadow-float">
          <Item icon={Plus} label="Add task" onChoose={choose(onAdd)} />
          {canEdit && <Item icon={Pencil} label="Rename" onChoose={choose(onRename)} />}
          {canEdit && <Item icon={Trash2} label="Delete" onChoose={choose(onDelete)} danger />}
        </div>,
        document.body,
      )}
    </>
  )
}
