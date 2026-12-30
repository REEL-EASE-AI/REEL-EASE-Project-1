import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

/**
 * Chromium (Chrome, Edge, Opera and Chrome on Android) can use an SVG filter as a backdrop filter, so what is behind the glass is bent along its
 * edge the way a lens bends it. Safari and Firefox cannot: there the glass is frosted instead (blurred a little, with the same rim and shine).
 */
const bends = typeof navigator !== 'undefined' && /Chrome\/\d/.test(navigator.userAgent) && !/CriOS|EdgiOS|FxiOS/.test(navigator.userAgent)

/** How far in from the edge the glass bends the picture (px): the rim of the lens, wide like the swell at the edge of water. Inside it the picture is left as it is. */
const BEZEL = 34
/** The most the picture is moved (px), at the very edge. */
const PUSH = 28
/** The ripple along the rim, like the surface of water: how far apart its crests are (px), and how much of the bend it takes away at the troughs and carries sideways. */
const SWELL = 90
const RIPPLE = 37
const TROUGH = 0.28
const DRIFT = 0.3
/** The same for glass that is meant to be there but not too much (the phone's tab bar in the dark theme). */
const GENTLE_PUSH = 6

/**
 * The map the filter reads: for every point of the pane, which way and how much to move the picture there. Red is sideways and green is up
 * and down, 128 meaning "not at all". Along the edge (a pill has curved ends, so it is round there) the picture is pulled in from further
 * inside, most at the rim and less and less towards the middle, which is how a thick edge of glass bends what is behind it. The pull swells and
 * eases along the edge and the picture is carried a little sideways with it, so what is behind runs like water at the rim and not like glass.
 * Returns null where the browser cannot draw it (the glass is then simply frosted).
 */
export function lensMap(width: number, height: number, radius: number): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(width, height)
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  const bezel = Math.min(BEZEL, Math.max(8, Math.min(width, height) / 2 - 2)) // a narrow pane is bent less deep, so its middle is never in the rim
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - width / 2
      const py = y + 0.5 - height / 2
      const qx = Math.abs(px) - (width / 2 - r) // how far past the straight part of the edge, sideways and up or down
      const qy = Math.abs(py) - (height / 2 - r)
      const ox = Math.max(qx, 0)
      const oy = Math.max(qy, 0)
      const out = Math.hypot(ox, oy)
      const depth = -(out + Math.min(Math.max(qx, qy), 0) - r) // how far in from the edge this point is
      let nx = 0
      let ny = 0 // which way the edge faces here
      if (out > 0) { nx = (Math.sign(px) * ox) / out; ny = (Math.sign(py) * oy) / out } else if (qx > qy) nx = Math.sign(px) || 1; else ny = Math.sign(py) || 1
      const base = depth >= bezel ? 0 : (1 - Math.max(depth, 0) / bezel) ** 1.6
      // How far along the edge this is (from the middle of the pane), which sets the ripple. It does not change with the depth, so the bend still weakens evenly inwards.
      const along = py * Math.abs(nx) + px * Math.abs(ny)
      const swell = 0.6 * Math.sin((along * 2 * Math.PI) / SWELL + Math.PI / 2) + 0.4 * Math.sin((along * 2 * Math.PI) / RIPPLE + Math.PI / 2) // 1 in the middle of the edge, -1 at the lowest
      const pull = base * (1 - (TROUGH * (1 - swell)) / 2)
      const drift = DRIFT * base * Math.sin((along * 2 * Math.PI) / 64) // sideways along the edge
      const i = (y * width + x) * 4
      img.data[i] = Math.max(0, Math.min(255, Math.round(128 - 127 * (nx * pull - ny * drift)))) // towards the middle of the pane
      img.data[i + 1] = Math.max(0, Math.min(255, Math.round(128 - 127 * (ny * pull + nx * drift))))
      img.data[i + 2] = 128
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL('image/png')
}

/** The filter, made for the size the glass has now. It draws nothing itself: the glass refers to it by its id. */
function Bend({ id, width, height, map, push }: { id: string; width: number; height: number; map: string; push: number }) {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" className="pointer-events-none absolute">
      <filter id={id} filterUnits="userSpaceOnUse" x="0" y="0" width={width} height={height} colorInterpolationFilters="sRGB">
        <feImage href={map} x="0" y="0" width={width} height={height} preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale={push * 2} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  )
}

/**
 * A pane of glass: what is behind it shows through almost clear, and is bent along the edge where the browser can (see `bends`). It has the look
 * of a pane too: a thin bright rim, a brighter corner where the light catches it, and a soft shadow under it. Its shape (radius, size,
 * position) is the caller's. `bend={false}` leaves it frosted only. Glass that changes size (the sidebar slides open) is frosted while it moves,
 * and gets its lens again, drawn for the new size, a moment after it has stopped.
 */
export function LiquidGlass({ className, style, gentle, bend = true, children }: { className?: string; style?: CSSProperties; gentle?: boolean; bend?: boolean; children: ReactNode }) {
  const id = `glass-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const box = useRef<HTMLDivElement>(null)
  const [lens, setLens] = useState<{ width: number; height: number; map: string } | null>(null)

  useLayoutEffect(() => {
    const el = box.current
    if (!bends || !bend || !el) return
    let drawn = ''
    let timer: number | undefined
    const draw = () => {
      const width = Math.round(el.offsetWidth)
      const height = Math.round(el.offsetHeight)
      drawn = `${width}x${height}`
      if (width <= 0 || height <= 0) return setLens(null)
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
      const map = lensMap(width, height, radius)
      setLens(map ? { width, height, map } : null)
    }
    draw()
    if (typeof ResizeObserver === 'undefined') return
    // While the size is changing the lens is dropped (the glass is frosted), and one is drawn for the size it ends up at, not one for every frame.
    const ro = new ResizeObserver(() => {
      if (`${Math.round(el.offsetWidth)}x${Math.round(el.offsetHeight)}` === drawn) return
      setLens(null)
      window.clearTimeout(timer)
      timer = window.setTimeout(draw, 160)
    })
    ro.observe(el)
    return () => { ro.disconnect(); window.clearTimeout(timer) }
  }, [])

  const push = gentle ? GENTLE_PUSH : PUSH
  const filter = lens ? `url(#${id}) blur(${gentle ? 2 : 1}px) saturate(${gentle ? 1.3 : 1.7})` : undefined
  return (
    <div ref={box} className={cn('glass', className)} data-bends={filter ? '' : undefined}
      style={filter ? { ...style, backdropFilter: filter, WebkitBackdropFilter: filter } : style}>
      {lens && <Bend id={id} {...lens} push={push} />}
      {children}
    </div>
  )
}
