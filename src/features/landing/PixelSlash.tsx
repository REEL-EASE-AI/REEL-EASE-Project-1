/** A slash, one pixel to a column: 4 across and 6 up, the way the brand font (Gerdox) draws its letters (a pixel is 0.13em, a capital 6 pixels high, and it stands one pixel above the baseline). */
const ROWS = [3, 3, 2, 1, 1, 0] as const

/**
 * The "/" of the headline. The brand font has no slash (see its @font-face in index.css), so this one is drawn in the same pixels, in the colour
 * of the words round it. The real "/" stays in the line, out of sight, for a screen reader and for copying.
 */
export function PixelSlash() {
  return (
    <>
      <span className="sr-only">/</span>
      <svg aria-hidden="true" viewBox="0 0 4 6" width="0.52em" height="0.78em" fill="currentColor" shapeRendering="crispEdges" className="mx-[0.065em] inline-block align-[0.13em]">
        {ROWS.map((x, y) => <rect key={y} x={x} y={y} width="1" height="1" />)}
      </svg>
    </>
  )
}
