import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { EllipsisVertical, Pencil, Plus, Trash2 } from '../../components/ui/PixelIcons'
import type { LucideIcon } from 'lucide-react'
import { useMedia } from '../../hooks/useMedia'
import { cn } from '../../lib/cn'

/** From here the app is drawn as a desktop (the same line the top bar uses): the choices are in the row itself, not behind the three dots. */
const DESKTOP = '(min-width: 1024px)'

/** One choice: only its picture. Its name is what a screen reader says (and what a test finds it by), not something written in the card. */
function Item({ icon: Icon, label, onChoose, danger }: { icon: LucideIcon; label: string; onChoose: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" aria-label={label} onClick={onChoose}
      className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-control transition-colors duration-150 ease-calm focus:outline-none',
        danger ? 'text-danger hover:bg-danger/10 focus-visible:bg-danger/10' : 'text-ink hover:bg-raised focus-visible:bg-raised')}>
      <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
    </button>
  )
}

/** On a desktop: one choice as a round icon button in the row beside the lists, with its name on hover and for a screen reader. */
function Inline({ icon: Icon, label, onChoose, danger }: { icon: LucideIcon; label: string; onChoose: () => void; danger?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onChoose}
      className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors duration-150 ease-calm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
        danger ? 'text-danger hover:bg-danger/10' : 'text-ink2 hover:bg-raised hover:text-ink')}>
      <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
    </button>
  )
}

const ITEM_W = 44 // px each choice
const GAP = 4
const PAD = 6
const MARGIN = 8 // from the edge of the screen

/**
 * What can be done with the list that is open: Add task, Rename and Delete (the last two only when a list is open, not with All lists), as
 * pictures only. On a desktop they are right there beside the lists, as three round icon buttons. On a phone, three dots beside the lists
 * open a small card with them, side by side in one row: a plus (Add task), a pencil (Rename) and a bin in red (Delete); the last two only when a list is open, not with All lists. The
 * card is as wide as its choices (never wider than the screen), so nothing in it has to be scrolled to. It is drawn over the page, not inside the bar,
 * so the bar's row that slides sideways cannot cut it off.
 */
export function ListMenu({ canEdit, onAdd, onRename, onDelete }: { canEdit: boolean; onAdd: () => void; onRename: () => void; onDelete: () => void }) {
  const desktop = useMedia(DESKTOP)
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<{ top: number; left?: number; right?: number; width?: number }>({ top: 0 })
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const count = canEdit ? 3 : 1

  const close = (restoreFocus: boolean) => { setOpen(false); if (restoreFocus) button.current?.focus() }
  const show = () => {
    const r = button.current!.getBoundingClientRect()
    if (count === 1) {
      // Alone, the card is as wide as its one picture (and its padding): only its right edge is placed, under the dots' right edge.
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

  useEffect(() => { if (desktop) setOpen(false) }, [desktop]) // the window became a desktop with the card open: the icons are in the row now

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

  if (desktop) {
    return (
      <div role="group" aria-label="List options" className="ml-1 flex shrink-0 items-center gap-0.5">
        <Inline icon={Plus} label="Add task" onChoose={onAdd} />
        {canEdit && <Inline icon={Pencil} label="Rename" onChoose={onRename} />}
        {canEdit && <Inline icon={Trash2} label="Delete" onChoose={onDelete} danger />}
      </div>
    )
  }

  return (
    <>
      <button ref={button} type="button" onClick={() => (open ? close(false) : show())} aria-label="List options" aria-haspopup="menu" aria-expanded={open}
        className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink2 transition-colors duration-150 ease-calm hover:bg-raised hover:text-ink', open && 'bg-raised text-ink')}>
        <EllipsisVertical size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div ref={menu} role="menu" aria-label="List options" aria-orientation="horizontal" onKeyDown={onKey} style={at}
          className={cn('fixed z-40 flex animate-rise gap-1 overflow-hidden rounded-card border border-line bg-card p-1.5 shadow-float', count === 1 && 'w-max max-w-[calc(100vw-1rem)]')}>
          <Item icon={Plus} label="Add task" onChoose={choose(onAdd)} />
          {canEdit && <Item icon={Pencil} label="Rename" onChoose={choose(onRename)} />}
          {canEdit && <Item icon={Trash2} label="Delete" onChoose={choose(onDelete)} danger />}
        </div>,
        document.body,
      )}
    </>
  )
}
