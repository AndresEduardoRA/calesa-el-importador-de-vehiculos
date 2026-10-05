import { describe, expect, it } from 'vitest'
import {
  AFORO_NONE,
  LOGISTICS_FILTER_PARAMS,
  buildLogisticsFilterGroups,
} from './logistics-filters'
import { LOGISTICS_NAV, isLogisticsNavActive } from './logistics-nav'
import type { FilterField } from '@/components/ui/filters/types'

const GROUPING_ROUTES = [
  '/logistica/embarques',
  '/logistica/declaraciones',
] as const

const SHIPMENTS = [{ reference: 'MSCU-2026-0468' }]
const DECLARATIONS = [{ id: 'd-1', duiNumber: '2026-C-104588' }]

/** Los campos de un grupo del panel, por su id. */
function fieldsOf(
  groups: ReturnType<typeof buildLogisticsFilterGroups>,
  id: string,
): FilterField[] {
  return groups.find((g) => g.id === id)?.fields ?? []
}

describe('visibilidad de embarques y declaraciones en la navegación', () => {
  it('publica Embarques y Declaraciones, en un grupo propio entre Trabajo y Respaldo', () => {
    const hrefs = LOGISTICS_NAV.flatMap((group) =>
      group.items.map((item) => item.href),
    )
    for (const route of GROUPING_ROUTES) {
      expect(hrefs).toContain(route)
    }

    // El orden importa: `LogisticsNavList` dibuja el badge según la posición
    // del grupo (píldora, texto, cifra tenue), y el del medio es el de texto.
    expect(LOGISTICS_NAV.map((group) => group.label)).toEqual([
      'Trabajo',
      'Se agrupan en',
      'Respaldo',
    ])
    const grouping = LOGISTICS_NAV.find((g) => g.label === 'Se agrupan en')
    expect(grouping?.items.map((item) => item.href)).toEqual([
      '/logistica/embarques',
      '/logistica/declaraciones',
    ])
  })

  it('Declaraciones lleva las vencidas en rojo y Embarques va sin número', () => {
    const items = LOGISTICS_NAV.flatMap((group) => group.items)
    const shipments = items.find((i) => i.href === '/logistica/embarques')
    const declarations = items.find(
      (i) => i.href === '/logistica/declaraciones',
    )

    expect(shipments?.badge).toBeUndefined()
    expect(shipments?.urgent).toBeUndefined()
    expect(declarations?.badge).toBe('customsOverdue')
    expect(declarations?.urgent).toBe(true)
  })

  it('enciende cada ítem en su ruta y en las de abajo, sin encender la Bandeja', () => {
    expect(
      isLogisticsNavActive('/logistica/embarques', '/logistica/embarques'),
    ).toBe(true)
    expect(
      isLogisticsNavActive(
        '/logistica/embarques',
        '/logistica/embarques/grupo',
      ),
    ).toBe(true)
    expect(
      isLogisticsNavActive(
        '/logistica/declaraciones',
        '/logistica/declaraciones/d-1',
      ),
    ).toBe(true)
    expect(isLogisticsNavActive('/logistica', '/logistica/embarques')).toBe(
      false,
    )
  })
})

describe('filtros de embarque, declaración y aforo en el panel de La cadena', () => {
  it('ofrece los grupos en orden: fase, antigüedad, embarque, nacionalización y documentos', () => {
    const groups = buildLogisticsFilterGroups({
      phases: [],
      shipments: SHIPMENTS,
      declarations: DECLARATIONS,
    })

    expect(groups.map((group) => group.id)).toEqual([
      'fase',
      'antiguedad',
      'embarque',
      'aduana',
      'documentos',
    ])
  })

  it('cada control escribe en el param de LOGISTICS_FILTER_PARAMS', () => {
    const P = LOGISTICS_FILTER_PARAMS
    const groups = buildLogisticsFilterGroups({
      phases: [],
      shipments: SHIPMENTS,
      declarations: DECLARATIONS,
    })

    const [shipment] = fieldsOf(groups, 'embarque')
    expect(shipment).toMatchObject({
      kind: 'single',
      label: 'Embarque',
      param: P.embarque,
      // La opción vale su referencia: es lo que filtra `?embarque=`.
      options: [{ value: 'MSCU-2026-0468', label: 'MSCU-2026-0468' }],
    })

    const [declaration, aforo] = fieldsOf(groups, 'aduana')
    expect(declaration).toMatchObject({
      kind: 'single',
      label: 'Declaración',
      param: P.declaracion,
      options: [{ value: 'd-1', label: '2026-C-104588' }],
    })
    expect(aforo).toMatchObject({
      kind: 'multi',
      label: 'Canal de aforo',
      param: P.aforo,
    })
    expect(
      aforo?.kind === 'multi' ? aforo.options.map((o) => o.value) : [],
    ).toEqual(['green', 'yellow', 'red', AFORO_NONE])
  })

  it('una declaración sin número de DUI se nombra igual', () => {
    const groups = buildLogisticsFilterGroups({
      phases: [],
      declarations: [{ id: 'd-2', duiNumber: null }],
    })
    const [declaration] = fieldsOf(groups, 'aduana')
    expect(declaration?.kind === 'single' ? declaration.options : []).toEqual([
      { value: 'd-2', label: 'Sin número de DUI' },
    ])
  })

  it('sin embarques ni declaraciones omite esos dos controles y deja el resto', () => {
    const groups = buildLogisticsFilterGroups({ phases: [] })

    expect(groups.map((group) => group.id)).toEqual([
      'fase',
      'antiguedad',
      'aduana',
      'documentos',
    ])
    // El canal de aforo no depende de ningún catálogo: va siempre.
    expect(fieldsOf(groups, 'aduana').map((f) => f.label)).toEqual([
      'Canal de aforo',
    ])
  })
})
