import { useEffect, useState, type RefObject } from 'react'

/** How far from the edge of what a face is on the pointer can be, in CSS pixels, before the face notices it: 4 CSS inches (a CSS inch is 96 pixels). */
export const NOTICE_PX = 4 * 96

/** How far from the middle the pointer is when the eyes are turned all the way to it. Nearer than this they turn less. */
const FULL_TURN_PX = 60

/**
 * Where the eyes of a face on `target` look to follow the mouse, each from -1 to 1 (right and down are positive), or null while there is nothing to follow:
 * the mouse is more than four inches away, it has left the window, or the person has asked for less motion. A finger or a pen does not count, only a mouse.
 * The assistant's button and the 0 of the 404 picture both use this, so the two look at the pointer in the same way.
 */
export function useLookAtPointer(target: RefObject<Element>): { x: number; y: number } | null {
  const [look, setLook] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let frame = 0
    let last: PointerEvent | null = null

    const update = () => {
      frame = 0
      const el = target.current
      if (!last || !el) return
      const r = el.getBoundingClientRect()
      const dx = last.clientX - (r.left + r.width / 2)
      const dy = last.clientY - (r.top + r.height / 2)
      const dist = Math.hypot(dx, dy)
      if (dist - r.width / 2 > NOTICE_PX) return setLook((p) => (p === null ? p : null))
      // Full turn once the pointer is a little way off; ease towards the middle as it gets close.
      const k = dist === 0 ? 0 : Math.min(1, dist / FULL_TURN_PX) / dist
      const next = { x: Math.round(dx * k * 20) / 20, y: Math.round(dy * k * 20) / 20 }
      setLook((p) => (p && p.x === next.x && p.y === next.y ? p : next))
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || reduce?.matches) return
      last = e
      if (!frame) frame = requestAnimationFrame(update)
    }
    const onLeave = () => { last = null; setLook(null) }

    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('mouseleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [target])

  return look
}
