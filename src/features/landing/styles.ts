import type { CSSProperties } from 'react'

// Shared by the landing page and its sections.

/** Marks a block for the scroll animation (see src/lib/scrollReveal.ts). `step` staggers blocks that arrive together, 90 ms each. */
export const reveal = (step = 0) => ({ 'data-reveal': '', style: { '--reveal-delay': `${step * 90}ms` } as CSSProperties })

/** The buttons: the brand blue for the main step, and a dark outlined one for the other. */
export const MAIN = 'inline-flex items-center justify-center rounded-md bg-accent font-medium text-white transition-colors hover:bg-accent-hover'
export const OUTLINE = 'inline-flex items-center justify-center rounded-md border border-ink/[0.16] bg-card font-medium text-ink transition-colors hover:bg-raised'

/** A card on the page, and a box sitting inside one. */
export const CARD = 'flex scroll-mt-6 flex-col overflow-hidden rounded-2xl border border-ink/[0.12] bg-card p-6'
export const INSET = 'rounded-xl border border-ink/[0.12] bg-page'
