import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { EllipsisVertical, Pencil, Trash2, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

/**
 * One choice: its picture over its name (Add task has no picture, only its name). When it is the only choice it is just its name on one line, in a
 * box that fits the word, not the tall box the three share.
 */
function Item({ icon: Icon, label, onChoose, danger, alone }: { icon?: LucideIcon; label: string; onChoose: () => void; danger?: boolean; alone?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onChoose}
      className={cn('flex min-w-0 items-center justify-center rounded-control font-medium transition-colors duration-150 ease-calm focus:outline-none',
        alone ? 'h-10 whitespace-nowrap px-4 text-[13px]' : 'h-16 flex-1 flex-col gap-1.5 px-1 text-[12px]',
        danger ? 'text-danger hover:bg-danger/10 focus-visible:bg-danger/10' : 'text-ink hover:bg-raised focus-visible:bg-raised')}>
      {/* Without a picture the space for it stays empty (beside two that have one), so the three names sit on one line. */}
      {Icon ? <Icon size={18} strokeWidth={1.5} className="shrink-0" aria-hidden="true" /> : !alone && <span aria-hidden="true" className="h-[18px] shrink-0" />}<span className="max-w-full truncate">{label}</span>
    </button>
  )
}

const ITEM_W = 84 // px each choice
const GAP = 4
const PAD = 6
const MARGIN = 8 // from the edge of the screen

/**
 * The three dots beside the lists. They open a small card with what can be done with the list that is open, side by side in one row, each
 * with its name (and a picture, except for Add task): Add task, Rename and Delete (the last two only when a list is open, not with All lists). The card is as
 * wide as its choices (never wider than the screen), so nothing in it has to be scrolled to. It is drawn over the page, not inside the bar,
 * so the bar's row that slides sideways cannot cut it off.
 */
export function ListMenu({ canEdit, onAdd, onRename, onDelete }: { canEdit: boolean; onAdd: () => void; onRename: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<{ top: number; left?: number; right?: number; width?: number }>({ top: 0 })
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const count = canEdit ? 3 : 1

  const close = (restoreFocus: boolean) => { setOpen(false); if (restoreFocus) button.current?.focus() }
  const show = () => {
    const r = button.current!.getBoundingClientRect()
    if (count === 1) {
      // Alone, the card is as wide as the word (and its padding): only its right edge is placed, under the dots' right edge.
      setAt({ top: r.bottom + 8, right: Math.max(MARGIN, window.innerWidth - r.right) })
      setOpen(true)
      return
    }
    const width = Math.min(count * ITEM_W + (count - 1) * GAP + PAD * 2 + 2, window.innerWidth - MARGIN * 2)
    // its right edge under the dots' right edge, moved sideways only as far as it takes to stay on the screen
    const left = Math.min(Math.max(MARGIN, r.right - width), window.innerWidth - width - MARGIN)
    setAt({ top: r.bottom + 8, left, width })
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
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!next) return
    e.preventDefault()
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + next + items.length) % items.length]?.focus()
  }

  const choose = (action: () => void) => () => { close(false); action() }

  return (
    <>
      <button ref={button} type="button" onClick={() => (open ? close(false) : show())} aria-label="List options" aria-haspopup="menu" aria-expanded={open}
        className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink', open && 'bg-raised text-ink')}>
        <EllipsisVertical size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div ref={menu} role="menu" aria-label="List options" aria-orientation="horizontal" onKeyDown={onKey} style={at}
          className={cn('fixed z-40 flex animate-rise gap-1 overflow-hidden rounded-card border border-line bg-card p-1.5 shadow-float', count === 1 && 'w-max max-w-[calc(100vw-1rem)]')}>
          <Item label="Add task" onChoose={choose(onAdd)} alone={count === 1} />
          {canEdit && <Item icon={Pencil} label="Rename" onChoose={choose(onRename)} />}
          {canEdit && <Item icon={Trash2} label="Delete" onChoose={choose(onDelete)} danger />}
        </div>,
        document.body,
      )}
    </>
  )
}
