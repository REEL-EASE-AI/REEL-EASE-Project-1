import { describe, expect, it } from 'vitest'
import { COVERS, DEFAULT_COVER, coverById } from '../../src/features/settings/covers'
import sql from '../../supabase/migrations/0015_more_covers.sql?raw'

/** The profile covers: eight gradients, no solid colours, and the database accepts exactly the ids the app offers (migration 0015). */
describe('the profile covers', () => {
  it('are eight gradients, each with its own name and id, and none is a plain colour', () => {
    expect(COVERS.map((c) => c.id)).toEqual(['dawn', 'ocean', 'aurora', 'sunset', 'blossom', 'meadow', 'midnight', 'ember'])
    expect(new Set(COVERS.map((c) => c.id)).size).toBe(8)
    expect(new Set(COVERS.map((c) => c.name)).size).toBe(8)
    for (const c of COVERS) {
      expect(c.background).toMatch(/linear-gradient\(/) // every one is a gradient
      expect(c.darkDim).toBeGreaterThanOrEqual(0)
      expect(c.darkDim).toBeLessThanOrEqual(1)
    }
  })

  it('show the default for an id that is not offered any more (the old solid colours) or is missing', () => {
    for (const old of ['blue', 'graphite', 'forest', 'nonsense', '', null, undefined]) expect(coverById(old)).toBe(DEFAULT_COVER)
    expect(coverById('ember').name).toBe('Ember')
  })

  it('are all accepted by the database check in migration 0015, which also still accepts the old solid ids', () => {
    const accepted = [...sql.slice(sql.indexOf('cover_style in (')).matchAll(/'([a-z]+)'/g)].map((m) => m[1])
    for (const c of COVERS) expect(accepted).toContain(c.id)
    for (const old of ['blue', 'graphite', 'forest']) expect(accepted).toContain(old) // rows that saved one stay valid
    expect(accepted).toHaveLength(11)
  })
})
