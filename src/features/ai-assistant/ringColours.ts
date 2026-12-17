/** The colours of the ring around the assistant button, as a loop: yellow, pink, purple, blue, cyan, pale cyan. */
export const RING_COLOURS: ReadonlyArray<readonly [number, number, number]> = [
  [255, 213, 74], [255, 93, 143], [177, 75, 244], [91, 77, 240], [34, 211, 238], [165, 243, 252], [255, 213, 74],
]

/** Colour at position t (0 to 1, wrapping) along the loop. */
export function ringAt(t: number): [number, number, number] {
  const f = (((t % 1) + 1) % 1) * (RING_COLOURS.length - 1)
  const i = Math.min(RING_COLOURS.length - 2, Math.floor(f))
  const k = f - i
  const a = RING_COLOURS[i]!
  const b = RING_COLOURS[i + 1]!
  return [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)]
}

/** The colours drift once round in this time. */
export const GRADIENT_PERIOD_MS = 5000
