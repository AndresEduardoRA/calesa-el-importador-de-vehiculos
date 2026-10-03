import { describe, expect, it } from 'vitest'
import {
  arrivalNote,
  buildContainerFilterGroups,
  buildContainerPlan,
  canConfirmArrival,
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

  it('una fase pedida se respeta aunque sea final, y una que no existe se ignora', () => {
    expect(visibleStateIds({ ...base, fases: ['z', 'nada'] }, states)).toEqual([
      'z',
    ])
  })
})

describe('arrivalNote', () => {
  it('«Llegó en contenedor X, dd/mm/aaaa»', () => {
    expect(arrivalNote(' MSKU1234567 ', '2026-10-03')).toBe(
      'Llegó en contenedor MSKU1234567, 03/10/2026',
    )
  })
})

describe('buildContainerPlan', () => {
  const items = [
    { itemId: 'i1', stateId: 's1', arrived: true, absentNote: 'ignorada' },
    { itemId: 'i2', stateId: 's2', arrived: false, absentNote: '  no venía ' },
    { itemId: 'i3', stateId: 's1', arrived: false, absentNote: '   ' },
  ]

  it('los marcados se mueven con la fase en que se vieron; los desmarcados se quedan', () => {
    const plan = buildContainerPlan(items)
    expect(plan.move).toEqual([{ itemId: 'i1', expectedStateId: 's1' }])
    expect(plan.stayCount).toBe(2)
  })

  it('sólo un desmarcado con texto lleva nota propia (recortada); la de un marcado no cuenta', () => {
    expect(buildContainerPlan(items).notes).toEqual([
      { itemId: 'i2', body: 'no venía' },
    ])
  })

  it('no se confirma sin fase destino ni sin ningún repuesto que haya llegado', () => {
    const plan = buildContainerPlan(items)
    expect(canConfirmArrival(plan, '')).toBe(false)
    expect(canConfirmArrival(plan, 'dest')).toBe(true)
    const none = buildContainerPlan(
      items.map((i) => ({ ...i, arrived: false })),
    )
    expect(canConfirmArrival(none, 'dest')).toBe(false)
  })

  it('lo describe en castellano, en singular y en plural', () => {
    expect(describePlan(buildContainerPlan(items))).toBe(
      'Se va a mover 1 repuesto; 2 quedan donde están.',
    )
    expect(
      describePlan(
        buildContainerPlan([
          { itemId: 'a', stateId: 's', arrived: true, absentNote: '' },
          { itemId: 'b', stateId: 's', arrived: true, absentNote: '' },
          { itemId: 'c', stateId: 's', arrived: false, absentNote: '' },
        ]),
      ),
    ).toBe('Se van a mover 2 repuestos; 1 queda donde está.')
    expect(
      describePlan(
        buildContainerPlan([
          { itemId: 'a', stateId: 's', arrived: true, absentNote: '' },
        ]),
      ),
    ).toBe('Se va a mover 1 repuesto.')
  })
})

describe('describeRange', () => {
  it('una fecha, un rango, o nada', () => {
    expect(describeRange('2026-11-10', '2026-11-10')).toBe('10/11/2026')
    expect(describeRange('2026-11-10', '2026-11-12')).toBe(
      '10/11/2026 – 12/11/2026',
    )
    expect(describeRange(null, null)).toBeNull()
    expect(describeRange('2026-11-10', null)).toBe('10/11/2026')
  })
})

describe('hasContainerFilters y el esquema del panel', () => {
  it('hay filtros con búsqueda, fase o terminados', () => {
    expect(hasContainerFilters(parseContainerFilters({}))).toBe(false)
    expect(hasContainerFilters(parseContainerFilters({ q: 'a' }))).toBe(true)
    expect(hasContainerFilters(parseContainerFilters({ fase: U1 }))).toBe(true)
    expect(
      hasContainerFilters(parseContainerFilters({ terminados: '1' })),
    ).toBe(true)
  })

  it('el panel ofrece la fase y los terminados con los params de la URL', () => {
    const groups = buildContainerFilterGroups([{ value: U1, label: 'En ruta' }])
    expect(groups.map((g) => g.id)).toEqual(['fase', 'terminados'])
    const params = groups.flatMap((g) =>
      g.fields.flatMap((f) => ('param' in f ? [f.param] : [])),
    )
    expect(params).toEqual(['fase', 'terminados'])
  })
})
