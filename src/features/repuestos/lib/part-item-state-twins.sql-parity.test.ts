import { describe, expect, it } from 'vitest'

import {
  partItemStateProbe,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * B3b de `docs/repuestos-y-flujos.md` (§2.2, §12): `change_part_item_state` y
 * `change_vehicle_state` son DOS evaluadores de UNA secuencia («misma secuencia,
 * evaluador por entidad», §1.1). El pedido fija que, para la transición
 * inexistente, la fase inactiva y los requisitos, los códigos y el orden de los
 * mensajes son los mismos, y que un test de paridad los compara. Éste es ese
 * test, en dos capas:
 *
 *  1. POR COMPORTAMIENTO (`twins`): los mismos casos, con fases de el mismo
 *     nombre en los dos flujos, contra las dos RPC — código y mensaje, byte a
 *     byte.
 *  2. POR TEXTO: cada mensaje de la secuencia está en los dos cuerpos con las
 *     mismas palabras, y aparecen EN EL MISMO ORDEN. Una reordenación del
 *     cuerpo (por ejemplo, mirar los requisitos antes que la transición)
 *     cambia qué ve el usuario cuando fallan dos cosas a la vez; el
 *     comportamiento sólo lo nota si hay un caso que las junte, el texto lo
 *     nota siempre.
 *
 * Lo que difiere A PROPÓSITO está en `divergences`, y este archivo lo fija
 * entero: una divergencia nueva tiene que decidirse acá, no aparecer sola.
 *
 * No necesita una base levantada: ver la cabecera de `test/sql-parity/catalog.ts`.
 */

const probe = partItemStateProbe()

/** Los mensajes de la secuencia, en el orden en que se evalúan. */
const SEQUENCE = [
  'Estado destino no encontrado',
  'está inactivo y ya no puede usarse como destino',
  'Transición no permitida entre esos estados',
  'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %',
  'Faltan documentos obligatorios para "%": %',
  'Faltan datos obligatorios para "%": %',
] as const

describe('por comportamiento: los mismos casos dan el mismo código y el mismo mensaje', () => {
  const twins = probe.twins

  it('son exactamente éstos: un caso nuevo tiene que decidirse acá', () => {
    expect(Object.keys(twins).sort()).toEqual([
      'destInactive',
      'destNotFound',
      'inactiveBeforeTransition',
      'noTransition',
      'plainMove',
      'requirementField',
      'requirementsOnlyWarn',
      'transitionBeforeRequirements',
    ])
  })

  it.each(Object.keys(twins).sort())(
    '%s: vehículos y repuestos dicen lo mismo',
    (key) => {
      const t = twins[key]!
      expect(t.parts).toEqual(t.vehicles)
    },
  )

  it('y los casos no son triviales: hay fallos de los tres tipos, con su código', () => {
    expect(twins['destNotFound']?.parts).toEqual({
      sqlstate: 'P0001',
      message: 'Estado destino no encontrado',
    })
    expect(twins['destInactive']?.parts.message).toMatch(
      /^El estado ".+" está inactivo y ya no puede usarse como destino$/,
    )
    expect(twins['noTransition']?.parts).toEqual({
      sqlstate: 'P0001',
      message: 'Transición no permitida entre esos estados',
    })
    expect(twins['requirementField']?.parts).toEqual({
      sqlstate: 'P0001',
      message: 'Faltan datos obligatorios para "Sonda B3b pide dato": Naviera',
    })
    // …y los que NO fallan, fallan en los dos lados por igual (control positivo).
    expect(twins['plainMove']?.parts).toEqual({ sqlstate: null, message: null })
    expect(twins['requirementsOnlyWarn']?.parts).toEqual({
      sqlstate: null,
      message: null,
    })
  })

  it('el ORDEN: inactiva antes que sin transición, y sin transición antes que los requisitos', () => {
    expect(twins['inactiveBeforeTransition']?.parts.message).toMatch(
      /está inactivo/,
    )
    expect(twins['transitionBeforeRequirements']?.parts.message).toBe(
      'Transición no permitida entre esos estados',
    )
  })
})

describe('lo que difiere A PROPÓSITO, fijado entero', () => {
  const div = probe.divergences

  it('son exactamente éstas', () => {
    expect(Object.keys(div).sort()).toEqual([
      'entityNotFound',
      'requirementDocument',
      'requirementDocumentAndField',
    ])
  })

  it('el ítem se llama repuesto y no vehículo, con el mismo código', () => {
    expect(div['entityNotFound']).toEqual({
      vehicles: { sqlstate: 'P0001', message: 'Vehículo no encontrado' },
      parts: { sqlstate: 'P0001', message: 'Repuesto no encontrado' },
    })
  })

  it('el requisito de documento agrega «(0 de m)»: no hay dónde subir archivos hasta B6 (vehículos sólo lo agrega cuando m > 1)', () => {
    expect(div['requirementDocument']).toEqual({
      vehicles: {
        sqlstate: 'P0001',
        message:
          'Faltan documentos obligatorios para "Sonda B3b pide documento": Sonda B3b Factura',
      },
      parts: {
        sqlstate: 'P0001',
        message:
          'Faltan documentos obligatorios para "Sonda B3b pide documento": Sonda B3b Factura (0 de 1)',
      },
    })
  })

  it('documento + dato: la misma oración, y sólo difiere el «(0 de m)» del documento', () => {
    expect(div['requirementDocumentAndField']).toEqual({
      vehicles: {
        sqlstate: 'P0001',
        message:
          'Faltan documentos obligatorios para "Sonda B3b pide ambos": Sonda B3b Factura. Faltan datos obligatorios: Naviera',
      },
      parts: {
        sqlstate: 'P0001',
        message:
          'Faltan documentos obligatorios para "Sonda B3b pide ambos": Sonda B3b Factura (0 de 1). Faltan datos obligatorios: Naviera',
      },
    })
    // Quitado el «(0 de 1)», es el mismo mensaje.
    const strip = (m: string | null) => m?.replace(' (0 de 1)', '')
    expect(
      strip(div['requirementDocumentAndField']?.parts.message ?? null),
    ).toBe(div['requirementDocumentAndField']?.vehicles.message)
  })
})

describe('por texto: los mismos mensajes, con las mismas palabras y en el mismo orden', () => {
  const vehicles = sqlFunction('change_vehicle_state').src
  const parts = sqlFunction('change_part_item_state').src

  it.each(SEQUENCE)('«%s» está en los dos cuerpos', (message) => {
    expect(vehicles).toContain(message)
    expect(parts).toContain(message)
  })

  it('aparecen en el MISMO orden en los dos cuerpos', () => {
    const order = (src: string) =>
      SEQUENCE.map((m) => [m, src.indexOf(m)] as const)
        .sort((a, b) => a[1] - b[1])
        .map(([m]) => m)
    expect(order(parts)).toEqual(order(vehicles))
    // Y es el de §2.2: destino, inactiva, transición, requisitos.
    expect(order(parts).slice(0, 3)).toEqual([
      'Estado destino no encontrado',
      'está inactivo y ya no puede usarse como destino',
      'Transición no permitida entre esos estados',
    ])
  })

  it('ningún mensaje de la secuencia lleva un código propio: son P0001 (un `raise exception` sin errcode) en los dos', () => {
    for (const src of [vehicles, parts]) {
      for (const message of SEQUENCE.slice(0, 3)) {
        const at = src.indexOf(message)
        // Del literal al `;` que cierra el raise: sin `using errcode`.
        const statement = src.slice(at, src.indexOf(';', at))
        expect(statement, message).not.toMatch(/errcode/)
      }
    }
  })

  it('el destino se valida activo con is_active en los dos', () => {
    expect(vehicles).toMatch(/not v_dest\.is_active/)
    expect(parts).toMatch(/not v_dest\.is_active/)
  })

  it('los requisitos: documentos y datos bloqueantes del destino, con kind, en los dos', () => {
    for (const src of [vehicles, parts]) {
      expect(src).toMatch(/is_blocking/)
      expect(src).toMatch(/kind = 'document'/)
      expect(src).toMatch(/kind = 'field'/)
      expect(src).toMatch(/string_agg\(cat\.label, ', ' order by cat\.label\)/)
    }
    expect(vehicles).toMatch(
      /_vehicle_field_is_set\(p_vehicle_id, req\.field_key\)/,
    )
    expect(parts).toMatch(
      /_part_item_field_is_set\(p_item_id, req\.field_key\)/,
    )
  })

  it('la diferencia de roles es la que el diseño pide: vehículos exime a owner/admin por get_my_role(), repuestos no', () => {
    expect(vehicles).toMatch(/get_my_role/)
    expect(vehicles).toMatch(/'owner', 'admin'/)
    expect(parts).not.toMatch(/get_my_role/)
    expect(parts).not.toMatch(/'owner'|'admin'/)
  })
})
