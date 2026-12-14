export type CoverKind = 'gradient' | 'solid'

export interface CoverTemplate {
  id: string
  name: string
  kind: CoverKind
  /** The CSS background drawn behind the cover's shapes. */
  background: string
  /** How much of the card colour covers it in dark mode (0 to 1), so bright covers do not glare at night. */
  darkDim: number
}

/**
 * The seven covers a user can pick from: four gradients and three solid colours.
 * The ids are stored with the user's settings (and checked by the database), so never rename one.
 */
export const COVERS: CoverTemplate[] = [
  {
    id: 'dawn', name: 'Dawn', kind: 'gradient', darkDim: 0.55,
    background: 'radial-gradient(90% 140% at 88% 0%, #f6b58a 0%, rgba(246,181,138,0) 58%), radial-gradient(80% 130% at 8% 100%, #9fb9f6 0%, rgba(159,185,246,0) 62%), linear-gradient(110deg, #cddcf8 0%, #f6e3d6 100%)',
  },
  {
    id: 'ocean', name: 'Ocean', kind: 'gradient', darkDim: 0.2,
    background: 'radial-gradient(70% 120% at 92% 0%, rgba(125,211,252,0.85) 0%, rgba(125,211,252,0) 60%), linear-gradient(115deg, #0ea5e9 0%, #2563eb 55%, #4f46e5 100%)',
  },
  {
    id: 'aurora', name: 'Aurora', kind: 'gradient', darkDim: 0.2,
    background: 'radial-gradient(70% 130% at 10% 100%, rgba(52,211,153,0.9) 0%, rgba(52,211,153,0) 62%), radial-gradient(70% 120% at 95% 0%, rgba(192,132,252,0.9) 0%, rgba(192,132,252,0) 60%), linear-gradient(120deg, #14b8a6 0%, #6366f1 100%)',
  },
  {
    id: 'sunset', name: 'Sunset', kind: 'gradient', darkDim: 0.2,
    background: 'radial-gradient(70% 130% at 6% 0%, rgba(253,186,116,0.95) 0%, rgba(253,186,116,0) 58%), linear-gradient(115deg, #f97316 0%, #ec4899 52%, #8b5cf6 100%)',
  },
  { id: 'blue', name: 'Blue', kind: 'solid', darkDim: 0.1, background: 'rgb(var(--accent))' },
  { id: 'graphite', name: 'Graphite', kind: 'solid', darkDim: 0, background: '#3b4252' },
  { id: 'forest', name: 'Forest', kind: 'solid', darkDim: 0.1, background: '#2f8f68' },
]

export const DEFAULT_COVER = COVERS[0]!

/** Unknown or missing ids (for example from an older saved profile) fall back to the default cover. */
export function coverById(id: string | null | undefined): CoverTemplate {
  return COVERS.find((c) => c.id === id) ?? DEFAULT_COVER
}
