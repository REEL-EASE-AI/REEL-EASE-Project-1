import { useEffect, useState, type CSSProperties } from 'react'

type Area = { top: number; height: number }

function read(): Area {
  const v = typeof window !== 'undefined' ? window.visualViewport : null
  return { top: Math.round(v?.offsetTop ?? 0), height: Math.round(v?.height ?? window.innerHeight) }
}

/**
 * The part of the screen that can be seen right now, as a style for a full-screen overlay. On a phone the on-screen keyboard covers the lower
 * part of the page without shrinking it (iPhones never shrink it), so an overlay stretched over the whole page ends up with its bottom, and the
 * buttons on it, behind the keyboard. Sized to what is visible, the card sits above the keyboard and its middle scrolls. `--view-h` is the same
 * height, for a card to take its own limit from (see `.dialog-card`).
 */
export function useVisibleArea(): CSSProperties {
  const [area, setArea] = useState<Area>(read)
  useEffect(() => {
    const v = window.visualViewport
    const update = () => setArea((a) => {
      const next = read()
      return next.top === a.top && next.height === a.height ? a : next
    })
    update()
    v?.addEventListener('resize', update)
    v?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      v?.removeEventListener('resize', update)
      v?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return { top: area.top, height: area.height, ['--view-h' as string]: `${area.height}px` }
}
