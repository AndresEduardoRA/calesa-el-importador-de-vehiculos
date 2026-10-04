import { describe, expect, it } from 'vitest'
import {
  arrivalNote,
  buildContainerFilterGroups,
  buildContainerPlan,
  canConfirmArrival,
  containerKey,
  containerPattern,
  describePlan,
  describeRange,
  hasContainerFilters,
  parseContainerFilters,
  visibleStateIds,
} from './containers'

const U1 = '11111111-1111-4111-8111-111111111111'
const U2 = '22222222-2222-4222-8222-222222222222'

describe('parseContainerFilters', () => {
  it('sin params: sin búsqueda, sin fases, sin terminados', () => {
    expect(parseContainerFilters({})).toEqual({
      q: null,
      fases: [],
      incluirTerminados: false,
    })
  })

  it('sólo conserva uuids en la fase, recorta el texto y reconoce ?terminados=1', () => {
    expect(
      parseContainerFilters({
        q: '  msku  ',
        fase: `${U1},no-es-uuid,${U2}`,
        terminados: '1',
      }),
    ).toEqual({ q: 'msku', fases: [U1, U2], incluirTerminados: true })
    expect(parseContainerFilters({ terminados: 'si' }).incluirTerminados).toBe(
      false,
    )
  })

  it('el patrón escapa los comodines que escribe el usuario', () => {
    expect(containerPattern(parseContainerFilters({ q: '50%_*' }))).toBe(
      '%50\\%\\_\\*%',
    )
    expect(containerPattern(parseContainerFilters({}))).toBeNull()
  })
})

describe('visibleStateIds', () => {
  const states = [
    { id: 'a', isFinal: false },
    { id: 'b', isFinal: false },
    { id: 'z', isFinal: true },
  ]
  const base = { q: null, fases: [], incluirTerminados: false }

  it('por defecto, las fases que no son finales', () => {
    expect(visibleStateIds(base, states)).toEqual(['a', 'b'])
  })

  it('con terminados, todas', () => {
    expect(
      visibleStateIds({ ...base, incluirTerminados: true }, states),
    ).toEqual(['a', 'b', 'z'])
  })

  it('una fase puntual se respeta aunque sea final, y una que no existe no suma nada', () => {
    expect(visibleStateIds({ ...base, fases: ['z'] }, states)).toEqual(['z'])
    expect(visibleStateIds({ ...base, fases: ['nope'] }, states)).toEqual([])
  })
})

describe('containerKey', () => {
  it('agrupa sin distinguir mayúsculas ni espacios de los costados', () => {
    expect(containerKey(' MSKU100 ')).toBe(containerKey('msku100'))
    expect(containerKey('MSKU 100')).not.toBe(containerKey('MSKU100'))
  })
})

describe('arrivalNote', () => {
  it('«Llegó en contenedor X, dd/mm/aaaa»', () => {
    expect(arrivalNote(' MSKU100 ', '2026-10-03')).toBe(
      'Llegó en contenedor MSKU100, 03/10/2026',
    )
  })
})

describe('buildContainerPlan', () => {
  it('las marcadas se mueven con la fase en que se las vio; las desmarcadas quedan', () => {
    const plan = buildContainerPlan([
      { unitId: U1, stateId: 'a', arrived: true },
      { unitId: U2, stateId: 'b', arrived: false },
    ])
    expect(plan.move).toEqual([{ unitId: U1, expectedStateId: 'a' }])
    expect(plan.stayCount).toBe(1)
  })

  it('no se puede confirmar sin fase destino o sin ninguna que llegó', () => {
    const some = buildContainerPlan([
      { unitId: U1, stateId: 'a', arrived: true },
    ])
    const none = buildContainerPlan([
      { unitId: U1, stateId: 'a', arrived: false },
    ])
    expect(canConfirmArrival(some, '')).toBe(false)
    expect(canConfirmArrival(none, 's')).toBe(false)
    expect(canConfirmArrival(some, 's')).toBe(true)
  })

  it('describe el plan en singular y plural', () => {
    expect(
      describePlan({
        move: [{ unitId: U1, expectedStateId: 'a' }],
        stayCount: 0,
      }),
    ).toBe('Se va a mover 1 unidad.')
    expect(
      describePlan({
        move: [
          { unitId: U1, expectedStateId: 'a' },
          { unitId: U2, expectedStateId: 'a' },
        ],
        stayCount: 1,
      }),
    ).toBe('Se van a mover 2 unidades; 1 queda donde está.')
    expect(
      describePlan({
        move: [{ unitId: U1, expectedStateId: 'a' }],
        stayCount: 3,
      }),
    ).toBe('Se va a mover 1 unidad; 3 quedan donde están.')
  })
})

describe('describeRange', () => {
  it('sin fechas, null; una fecha igual en las dos puntas, una; distintas, un rango', () => {
    expect(describeRange(null, null)).toBeNull()
    expect(describeRange('2026-11-10', '2026-11-10')).toBe(
      describeRange('2026-11-10', null),
    )
    expect(describeRange('2026-11-10', '2026-11-12')).toMatch(/ – /)
  })
})

describe('filtros del panel', () => {
  it('hasContainerFilters distingue «no hay contenedores» de «el filtro no dejó ninguno»', () => {
    expect(hasContainerFilters(parseContainerFilters({}))).toBe(false)
    expect(hasContainerFilters(parseContainerFilters({ q: 'a' }))).toBe(true)
    expect(
      hasContainerFilters(parseContainerFilters({ terminados: '1' })),
    ).toBe(true)
  })

  it('el esquema tiene la fase y «Incluir terminados»', () => {
    const groups = buildContainerFilterGroups([{ value: 'a', label: 'A' }])
    expect(groups.map((g) => g.id)).toEqual(['fase', 'terminados'])
  })
})
