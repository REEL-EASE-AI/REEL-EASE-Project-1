import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

/**
 * Chromium (Chrome, Edge, Opera and Chrome on Android) can use an SVG filter as a backdrop filter, so what is behind the glass is bent at its
 * edges the way a lens bends it. Safari and Firefox cannot: there the glass is frosted instead (blurred and tinted), with the same rim and shine.
 */
const bends = typeof navigator !== 'undefined' && /Chrome\/\d/.test(navigator.userAgent) && !/CriOS|EdgiOS|FxiOS/.test(navigator.userAgent)

/** How far inside the glass its edge bends the picture: a bezel this wide (in px), at the ends and at the top and bottom. */
const BEZEL_X = 22
const BEZEL_Y = 16
/** The most the picture is moved, in px, at the very edge. */
const PUSH = 40

type Stops = Array<[offset: number, value: number]>

/** The displacement along one axis: pushed inwards at both edges, most at the rim, and not at all in the middle. 128 is "no move". */
function edge(length: number, bezel: number): Stops {
  const b = Math.min(bezel, length / 2) / length
  const stops: Stops = []
  const n = 8
  for (let i = 0; i <= n; i++) { const u = i / n; stops.push([u * b, 128 + 127 * (1 - u) ** 2]) } // the start edge: 255 down to 128
  for (let i = 0; i <= n; i++) { const u = i / n; stops.push([1 - b + u * b, 128 - 128 * u ** 2]) } // the end edge: 128 down to 0
  return stops
}

/** One channel of the displacement map as a picture: red moves things sideways, green up and down. */
function channel(axis: 'x' | 'y', stops: Stops): string {
  const colour = (v: number) => (axis === 'x' ? `rgb(${Math.round(v)},0,0)` : `rgb(0,${Math.round(v)},0)`)
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'><defs><linearGradient id='g' x1='0' y1='0' x2='${axis === 'x' ? 1 : 0}' y2='${axis === 'y' ? 1 : 0}'>${stops.map(([o, v]) => `<stop offset='${o.toFixed(4)}' stop-color='${colour(v)}'/>`).join('')}</linearGradient></defs><rect width='100' height='100' fill='#000'/><rect width='100' height='100' fill='url(#g)'/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** The filter, made for the size the glass has now. It draws nothing itself: the glass refers to it by its id. */
function Bend({ id, width, height }: { id: string; width: number; height: number }) {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" className="pointer-events-none absolute">
      <filter id={id} filterUnits="userSpaceOnUse" x="0" y="0" width={width} height={height} colorInterpolationFilters="sRGB">
        <feImage href={channel('x', edge(width, BEZEL_X))} x="0" y="0" width={width} height={height} preserveAspectRatio="none" result="sideways" />
        <feImage href={channel('y', edge(height, BEZEL_Y))} x="0" y="0" width={width} height={height} preserveAspectRatio="none" result="upDown" />
        <feBlend in="sideways" in2="upDown" mode="screen" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale={PUSH} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  )
}

/**
 * A pane of glass: what is behind it shows through, blurred a little, and bent at the edges where the browser can (see `bends`). It has the
 * shine of a pane too: a bright rim along the top and the edges, and a soft shadow under it. Its shape (radius, size, position) is the caller's.
 */
export function LiquidGlass({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  const id = `glass-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)

  useLayoutEffect(() => {
    const el = box.current
    if (!bends || !el) return
    const measure = () => setSize({ width: Math.round(el.offsetWidth), height: Math.round(el.offsetHeight) })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const filter = bends && size && size.width > 0 && size.height > 0 ? `url(#${id}) blur(2px) saturate(1.8) brightness(1.05)` : undefined
  return (
    <div ref={box} className={cn('glass', className)} data-bends={filter ? '' : undefined}
      style={filter ? { ...style, backdropFilter: filter, WebkitBackdropFilter: filter } : style}>
      {filter && size && <Bend id={id} width={size.width} height={size.height} />}
      {children}
    </div>
  )
}
