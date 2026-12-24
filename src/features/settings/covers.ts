export interface CoverTemplate {
  id: string
  name: string
  /** The CSS background drawn behind the cover's shapes. */
  background: string
  /** How much of the card colour covers it in dark mode (0 to 1), so bright covers do not glare at night. */
  darkDim: number
}

/**
 * The eight covers a user can pick from, all gradients: the first four, then four more.
 * The ids are stored with the user's settings (and checked by the database, see migration 0015), so never rename one.
 * "blue", "graphite" and "forest" were solid colours that are no longer offered; the database still accepts them for profiles that saved one,
 * and those profiles show the default cover (see coverById).
 */
export const COVERS: CoverTemplate[] = [
  {
    id: 'dawn', name: 'Dawn', darkDim: 0.55,
    background: 'radial-gradient(90% 140% at 88% 0%, #f6b58a 0%, rgba(246,181,138,0) 58%), radial-gradient(80% 130% at 8% 100%, #9fb9f6 0%, rgba(159,185,246,0) 62%), linear-gradient(110deg, #cddcf8 0%, #f6e3d6 100%)',
  },
  {
    id: 'ocean', name: 'Ocean', darkDim: 0.2,
    background: 'radial-gradient(70% 120% at 92% 0%, rgba(125,211,252,0.85) 0%, rgba(125,211,252,0) 60%), linear-gradient(115deg, #0ea5e9 0%, #2563eb 55%, #4f46e5 100%)',
  },
  {
    id: 'aurora', name: 'Aurora', darkDim: 0.2,
    background: 'radial-gradient(70% 130% at 10% 100%, rgba(52,211,153,0.9) 0%, rgba(52,211,153,0) 62%), radial-gradient(70% 120% at 95% 0%, rgba(192,132,252,0.9) 0%, rgba(192,132,252,0) 60%), linear-gradient(120deg, #14b8a6 0%, #6366f1 100%)',
  },
  {
    id: 'sunset', name: 'Sunset', darkDim: 0.2,
    background: 'radial-gradient(70% 130% at 6% 0%, rgba(253,186,116,0.95) 0%, rgba(253,186,116,0) 58%), linear-gradient(115deg, #f97316 0%, #ec4899 52%, #8b5cf6 100%)',
  },
  {
    id: 'blossom', name: 'Blossom', darkDim: 0.5,
    background: 'radial-gradient(80% 140% at 90% 0%, rgba(253,164,175,0.85) 0%, rgba(253,164,175,0) 60%), radial-gradient(70% 130% at 5% 100%, rgba(196,181,253,0.9) 0%, rgba(196,181,253,0) 62%), linear-gradient(115deg, #fbcfe8 0%, #f5d0fe 55%, #ddd6fe 100%)',
  },
  {
    id: 'meadow', name: 'Meadow', darkDim: 0.2,
    background: 'radial-gradient(70% 130% at 8% 0%, rgba(217,249,157,0.9) 0%, rgba(217,249,157,0) 58%), linear-gradient(120deg, #84cc16 0%, #22c55e 48%, #0d9488 100%)',
  },
  {
    id: 'midnight', name: 'Midnight', darkDim: 0,
    background: 'radial-gradient(70% 130% at 92% 0%, rgba(129,140,248,0.6) 0%, rgba(129,140,248,0) 60%), radial-gradient(60% 120% at 6% 100%, rgba(168,85,247,0.35) 0%, rgba(168,85,247,0) 62%), linear-gradient(120deg, #0f172a 0%, #1e1b4b 50%, #4c1d95 100%)',
  },
  {
    id: 'ember', name: 'Ember', darkDim: 0.2,
    background: 'radial-gradient(70% 130% at 92% 0%, rgba(254,240,138,0.9) 0%, rgba(254,240,138,0) 58%), linear-gradient(115deg, #f59e0b 0%, #ef4444 55%, #be123c 100%)',
  },
]

export const DEFAULT_COVER = COVERS[0]!

/** Unknown or missing ids (for example from an older saved profile) fall back to the default cover. */
export function coverById(id: string | null | undefined): CoverTemplate {
  return COVERS.find((c) => c.id === id) ?? DEFAULT_COVER
}
