import { useEffect, useRef, type MutableRefObject } from 'react'

/** The canvas is this many CSS pixels square, centred on the button: room for the tallest wave round the 62px ring. */
export const CALL_RING_BOX = 104
const CENTRE = CALL_RING_BOX / 2
const BUTTON_R = 24 // the button is 48px across; nothing is drawn on it
const REST_R = 28.5 // the plain ring: a 5px band whose outer edge is 31px out, like the ring shown while the chat is open
const BAND = 5
const MAX_LIFT = 15 // how far the tallest crest rises at full volume
const STEPS = 144

/** The colours of the wave, round the loop: blue, indigo, red, orange (the crest), pale orange, periwinkle, back to blue. */
const STOPS = ['#2f8cf0', '#4a3fc4', '#d6455d', '#ff6a1a', '#ffb27a', '#5b7cf0', '#2f8cf0']

/** Back-to-front. The first two are fainter, wider echoes of the wave, like the layered ribbons in a sound-wave picture. */
const LAYERS = [
  { phase: 3.4, grow: 5, alpha: 0.16, echo: true },
  { phase: 1.7, grow: 2.5, alpha: 0.3, echo: true },
  { phase: 0, grow: 0, alpha: 1, echo: false },
]

/** A wandering wave round the ring, between -1 and 1: three sines that drift at different speeds. */
const wave = (angle: number, time: number, phase: number) =>
  0.6 * Math.sin(3 * angle - 0.0045 * time + phase) + 0.3 * Math.sin(5 * angle + 0.0062 * time + 1.3 + phase) + 0.1 * Math.sin(8 * angle - 0.009 * time + 2.1 + phase)

/**
 * `spin` is the angle of the crest. The colours turn with it, so the orange is always on the tallest crest and the blue on the
 * low ripples. `amp` is 0 for the plain ring and 1 for the loudest wave.
 */
function paint(ctx: CanvasRenderingContext2D, time: number, spin: number, amp: number) {
  ctx.clearRect(0, 0, CALL_RING_BOX, CALL_RING_BOX)
  const colour = typeof ctx.createConicGradient === 'function'
    ? ctx.createConicGradient(spin - Math.PI, CENTRE, CENTRE)
    : ctx.createLinearGradient(0, 0, CALL_RING_BOX, CALL_RING_BOX)
  STOPS.forEach((c, i) => colour.addColorStop(i / (STOPS.length - 1), c))
  ctx.fillStyle = colour

  for (const layer of LAYERS) {
    const alpha = layer.echo ? layer.alpha * Math.min(1, amp * 3) : layer.alpha
    if (alpha < 0.01) continue
    ctx.globalAlpha = alpha
    ctx.beginPath()
    const inner: Array<[number, number]> = []
    for (let i = 0; i < STEPS; i++) {
      const a = (i / STEPS) * Math.PI * 2
      const crest = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(a - spin), 2) // one tall crest, small ripples elsewhere
      const w = wave(a, time, layer.phase)
      const thick = BAND + layer.grow * amp + amp * 3.5 * crest * (0.5 + 0.5 * w)
      let r = REST_R + amp * MAX_LIFT * crest * (w >= 0 ? w : w * 0.15) // dips are shallow: they must not reach the button
      if (r - thick / 2 < BUTTON_R + 0.5) r = BUTTON_R + 0.5 + thick / 2
      const cos = Math.cos(a)
      const sin = Math.sin(a)
      const out = r + thick / 2
      const inn = r - thick / 2
      if (i === 0) ctx.moveTo(CENTRE + out * cos, CENTRE + out * sin)
      else ctx.lineTo(CENTRE + out * cos, CENTRE + out * sin)
      inner.push([CENTRE + inn * cos, CENTRE + inn * sin])
    }
    ctx.closePath()
    ctx.moveTo(inner[0]![0], inner[0]![1])
    for (let i = 1; i < inner.length; i++) ctx.lineTo(inner[i]![0], inner[i]![1])
    ctx.closePath()
    ctx.fill('evenodd') // the outer outline and the inner one together make a band with the middle left empty
  }
  ctx.globalAlpha = 1
}

/**
 * The gradient outline round the assistant button while it has been called. Plain when nobody is talking; while someone is,
 * it waves like sound, taller the louder they are. The loudness comes from `level`, read every frame without re-rendering.
 * With reduced motion it stays a still ring.
 */
export function CallRing({ speaking, level, leaving }: { speaking: boolean; level: MutableRefObject<number>; leaving: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const speakingNow = useRef(speaking)
  speakingNow.current = speaking

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const dpr = window.devicePixelRatio || 1
    el.width = Math.round(CALL_RING_BOX * dpr)
    el.height = Math.round(CALL_RING_BOX * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')

    let amp = 0
    let time = 0
    let spin = 0
    let prev = performance.now()
    let raf = 0
    const frame = (now: number) => {
      const dt = Math.min(64, Math.max(0, now - prev))
      prev = now
      const still = Boolean(reduce?.matches)
      // Up quickly when sound arrives, down gently when it stops. Never below a small wave while someone is talking, so a
      // quiet voice still shows.
      const target = still || !speakingNow.current ? 0 : Math.max(0.2, level.current)
      const k = 1 - Math.pow(1 - (target > amp ? 0.3 : 0.07), dt / 16.7)
      amp += (target - amp) * k
      if (!still) {
        time += dt * (1 + amp * 1.5) // louder, livelier
        spin += dt * 0.00196 // once round in 3.2 seconds, as the ring shown with the chat open does
      }
      paint(ctx, time, spin, amp)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [level])

  return (
    <canvas ref={canvas} aria-hidden="true" data-leaving={leaving || undefined}
      className="call-ring pointer-events-none absolute"
      style={{ width: CALL_RING_BOX, height: CALL_RING_BOX, left: '50%', top: '50%', marginLeft: -CALL_RING_BOX / 2, marginTop: -CALL_RING_BOX / 2 }} />
  )
}
