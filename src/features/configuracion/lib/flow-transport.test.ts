import { describe, expect, it } from 'vitest'
import {
  EMPTY_TRANSPORT_LISTS,
  SHARE_CANDIDATES,
  effectiveLists,
  isUnrestricted,
  keepCandidates,
  sameIds,
  sameOffer,
  flowsThatOffer,
  shareBlockedReason,
  NO_SHARES,
  withSavedOption,
  type FlowTransportLists,
} from './flow-transport'

const A = { id: 'a', name: 'Alfa' }
const B = { id: 'b', name: 'Beta' }
const Z = { id: 'z', name: 'Zeta' }

describe('withSavedOption', () => {
  it('sin valor guardado devuelve las opciones tal cual', () => {
    expect(withSavedOption([A, B], null)).toEqual([A, B])
  })

  it('un valor guardado que sigue en la oferta no se duplica', () => {
    expect(withSavedOption([A, B], B)).toEqual([A, B])
  })

  it('un valor guardado que salió de la oferta se re-agrega, ordenado por nombre', () => {
    expect(withSavedOption([A, Z], B).map((o) => o.id)).toEqual(['a', 'b', 'z'])
  })

  it('no muta la lista de entrada', () => {
    const options = [A, Z]
    withSavedOption(options, B)
    expect(options).toEqual([A, Z])
  })
})

describe('listas', () => {
  it('una lista vacía no restringe', () => {
    expect(isUnrestricted([])).toBe(true)
    expect(isUnrestricted(['a'])).toBe(false)
  })

  it('keepCandidates descarta lo que ya no es candidato y los repetidos', () => {
    expect(keepCandidates(['a', 'x', 'a', 'b'], [A, B])).toEqual(['a', 'b'])
  })

  it('sameIds ignora el orden', () => {
    expect(sameIds(['a', 'b'], ['b', 'a'])).toBe(true)
    expect(sameIds(['a'], ['a', 'b'])).toBe(false)
  })

  it('sameOffer compara las tres listas y con quién se comparte', () => {
    const base = { ...EMPTY_TRANSPORT_LISTS, shareFrom: null }
    expect(sameOffer(base, { ...base })).toBe(true)
    expect(sameOffer(base, { ...base, shareFrom: 'usa' })).toBe(false)
    expect(sameOffer(base, { ...base, carrierIds: ['a'] })).toBe(false)
    expect(
      sameOffer(
        { ...base, originPortIds: ['a', 'b'] },
        { ...base, originPortIds: ['b', 'a'] },
      ),
    ).toBe(true)
  })
})

describe('effectiveLists', () => {
  const lists: Record<'usa' | 'china' | 'parts', FlowTransportLists> = {
    usa: { ...EMPTY_TRANSPORT_LISTS, originPortIds: ['u'] },
    china: EMPTY_TRANSPORT_LISTS,
    parts: { ...EMPTY_TRANSPORT_LISTS, originPortIds: ['p'] },
  }

  it('sin compartir, la oferta propia', () => {
    expect(effectiveLists('parts', null, lists).originPortIds).toEqual(['p'])
  })

  it('compartida, la del otro flujo (las propias quedan guardadas pero no se leen)', () => {
    expect(effectiveLists('parts', 'usa', lists).originPortIds).toEqual(['u'])
  })
})

describe('con quién se puede compartir', () => {
  it('hoy sólo USA y Repuestos: China no existe todavía', () => {
    expect(SHARE_CANDIDATES.usa).toEqual(['parts'])
    expect(SHARE_CANDIDATES.parts).toEqual(['usa'])
    expect(SHARE_CANDIDATES.china).toEqual([])
    for (const list of Object.values(SHARE_CANDIDATES)) {
      expect(list).not.toContain('china')
    }
  })
})

describe('shareBlockedReason: la oferta compartida es de un solo nivel', () => {
  it('sin nadie compartiendo, Repuestos puede usar la de USA', () => {
    expect(shareBlockedReason('parts', 'usa', NO_SHARES)).toBeNull()
  })

  it('no se puede usar la propia', () => {
    expect(shareBlockedReason('usa', 'usa', NO_SHARES)).toMatch(/propia/)
  })

  it('no se puede usar la de un flujo que a su vez usa la de otro', () => {
    expect(
      shareBlockedReason('parts', 'usa', { ...NO_SHARES, usa: 'china' }),
    ).toMatch(/USA ya usa la oferta de China/)
  })

  it('no se puede compartir mientras otro flujo comparte con éste', () => {
    expect(
      shareBlockedReason('usa', 'parts', { ...NO_SHARES, china: 'usa' }),
    ).toMatch(/China ya usa la oferta de USA/)
  })

  it('compartir con el mismo flujo que ya se comparte sigue siendo válido', () => {
    expect(
      shareBlockedReason('parts', 'usa', { ...NO_SHARES, parts: 'usa' }),
    ).toBeNull()
  })
})

describe('flowsThatOffer', () => {
  it('sin nadie que lo tenga en su lista, ninguno', () => {
    expect(flowsThatOffer([], { ...NO_SHARES, parts: 'usa' })).toEqual([])
  })

  it('los flujos que lo tienen en su lista propia', () => {
    expect(flowsThatOffer(['usa'], NO_SHARES)).toEqual(['usa'])
  })

  it('suma a quien comparte con uno de ellos: lo ofrece aunque no lo tenga en su lista', () => {
    expect(flowsThatOffer(['usa'], { ...NO_SHARES, parts: 'usa' })).toEqual([
      'parts',
      'usa',
    ])
  })

  it('quien comparte con un flujo que no lo tiene, no lo ofrece', () => {
    expect(flowsThatOffer(['china'], { ...NO_SHARES, parts: 'usa' })).toEqual([
      'china',
    ])
  })
})
