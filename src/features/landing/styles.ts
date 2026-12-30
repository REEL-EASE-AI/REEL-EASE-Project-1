import type { CSSProperties } from 'react'

// Shared by the landing page and its sections.

/** Marks a block for the scroll animation (see src/lib/scrollReveal.ts). `step` staggers blocks that arrive together, 90 ms each. */
export const reveal = (step = 0) => ({ 'data-reveal': '', style: { '--reveal-delay': `${step * 90}ms` } as CSSProperties })

/** The buttons: the brand blue for the main step, and a dark outlined one for the other. */
export const MAIN = 'inline-flex items-center justify-center rounded-md bg-accent font-medium text-white transition-colors hover:bg-accent-hover'
export const OUTLINE = 'inline-flex items-center justify-center rounded-md border border-ink/[0.16] bg-card font-medium text-ink transition-colors hover:bg-raised'

/** A soft glow of the brand blue from two corners of a picture (each an origin such as '100% 0%'), to sit behind what is drawn on it. How strong it is comes from the theme (--glow-main, --glow-side in index.css): none in light mode and only a hint in dark mode. */
export const glow = (a: string, b: string): CSSProperties => ({
  backgroundImage: `radial-gradient(120% 100% at ${a}, rgb(var(--accent) / var(--glow-main)), transparent 55%), radial-gradient(90% 80% at ${b}, rgb(var(--accent) / var(--glow-side)), transparent 60%)`,
})
/** The fill of a time block in the pictures: a light blue, about as light as the green it replaced, so the white text on it reads as it did. */
export const LIGHT_BLUE_BLOCK = '#7aa7ff'
/** A faint grid of dots that fades out from the middle, over the glow. */
export const DOTS: CSSProperties = {
  backgroundImage: 'radial-gradient(rgb(var(--ink) / 0.18) 1px, transparent 1.3px)',
  backgroundSize: '18px 18px',
  maskImage: 'radial-gradient(ellipse at 35% 45%, #000 0%, transparent 78%)',
  WebkitMaskImage: 'radial-gradient(ellipse at 35% 45%, #000 0%, transparent 78%)',
}

/** A card on the page, and a box sitting inside one. */
export const CARD = 'group/card flex scroll-mt-16 flex-col overflow-hidden rounded-2xl border border-ink/[0.12] bg-card p-6'
export const INSET = 'rounded-xl border border-ink/[0.12] bg-page'

/** The faint grid of dots behind the first screen of the home page, fading out toward its foot. Use it on a layer of its own behind the words. */
const GRID_FADE = 'linear-gradient(to bottom, #000 55%, transparent)'
export const GRID_DOTS: CSSProperties = {
  backgroundImage: 'radial-gradient(rgb(var(--ink) / 0.14) 1px, transparent 1.4px)',
  backgroundSize: '26px 26px',
  maskImage: GRID_FADE,
  WebkitMaskImage: GRID_FADE,
}
