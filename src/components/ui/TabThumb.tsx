import { useRef } from 'react'

/** The ease of the slide: quick off the mark, then settling softly. */
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
/** The edge the container is moving towards gets there first, and the edge it leaves follows after: that is what stretches it, like a drop of liquid, on the way. */
export const LEAD_MS = 260
export const TRAIL_MS = 440

/**
 * The one round container behind the icon of the page you are on, in the phone's tab bar. It is a single shape that slides to the icon you
 * choose: its front edge goes first and its back edge follows, so it stretches on the way and settles into the new place.
 *
 * It sits in the bar's padding (the bar sets `--gap`, and `p-[var(--gap)]`), so it is as high as the icons' row and its ends are round with the same
 * gap all the way round: its curves are concentric with the bar's own, whichever icon it is on. It is placed behind the icons (they are `relative z-10`).
 * With no page of the bar open (Settings is not in it) it fades out where it was.
 */
export function TabThumb({ index, count }: { index: number; count: number }) {
  const was = useRef(Math.max(index, 0))
  const way = useRef(1)
  if (index >= 0 && index !== was.current) {
    way.current = index > was.current ? 1 : -1
    was.current = index
  }
  const at = was.current
  const lead = `${LEAD_MS}ms ${EASE}`
  const trail = `${TRAIL_MS}ms ${EASE}`
  const cell = `(100% - 2 * var(--gap)) / ${count}`
  return (
    <span aria-hidden="true" data-tab-thumb={at} data-way={way.current > 0 ? 'right' : 'left'} data-shown={index >= 0 ? '' : undefined}
      className="pointer-events-none absolute z-0 rounded-full bg-[rgb(var(--accent)/0.1)] dark:bg-[rgb(255_255_255/0.1)] motion-reduce:!transition-none"
      style={{
        top: 'var(--gap)',
        bottom: 'var(--gap)',
        left: `calc(var(--gap) + ${at} * ${cell})`,
        right: `calc(var(--gap) + ${count - 1 - at} * ${cell})`,
        opacity: index >= 0 ? 1 : 0,
        transition: way.current > 0 ? `right ${lead}, left ${trail}, opacity 150ms ease` : `left ${lead}, right ${trail}, opacity 150ms ease`,
      }} />
  )
}
