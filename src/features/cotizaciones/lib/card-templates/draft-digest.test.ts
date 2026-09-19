import { describe, expect, it } from 'vitest'
import { draftDigest } from './draft-digest'

describe('draftDigest', () => {
  it('es estable: la misma definición produce siempre la misma huella', async () => {
    const definition = { width: 960, columns: [{ id: 'a', width: 100 }] }
    const [a, b] = await Promise.all([
      draftDigest(definition),
      draftDigest(definition),
    ])
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })

  it('no depende del orden de las claves (canónica)', async () => {
    const a = await draftDigest({ width: 960, height: 400 })
    const b = await draftDigest({ height: 400, width: 960 })
    expect(a).toBe(b)
  })

  it('no depende del orden de las claves anidadas ni dentro de arrays', async () => {
    const a = await draftDigest({
      groups: [{ id: 'g1', rows: [], aside: [] }],
      width: 960,
    })
    const b = await draftDigest({
      width: 960,
      groups: [{ aside: [], rows: [], id: 'g1' }],
    })
    expect(a).toBe(b)
  })

  it('cualquier diferencia de contenido cambia la huella', async () => {
    const a = await draftDigest({ width: 960 })
    const b = await draftDigest({ width: 961 })
    expect(a).not.toBe(b)
  })

  it('distingue null de undefined/ausente, y arrays de objetos', async () => {
    const a = await draftDigest({ x: null })
    const b = await draftDigest({})
    const c = await draftDigest([1, 2, 3])
    expect(a).not.toBe(b)
    expect(c).toMatch(/^[0-9a-f]{64}$/)
  })
})
