import { describe, expect, it } from 'vitest'

import {
  readMigration,
  columnUpdateGrants,
  sqlFunction,
  sqlTrigger,
  tablePolicies,
} from '../../../../test/sql-parity/catalog'

/**
 * H2 de `docs/DECISIONES.md` › «Flujos por origen» (migración `20261004180000`): lo que la fase ACTUAL pide de
 * forma BLOQUEANTE no se puede vaciar desde la propia entidad, en los tres flujos. Un dato
 * (`kind = 'field'`) no se deja vacío y un documento (`kind = 'document'`) no baja de `min_files`;
 * cambiar el valor sigue permitido y lo que «sólo avisa» no frena.
 *
 * Lo que este archivo fija —sin base levantada, del catálogo congelado— es lo que la conducta
 * necesita para no divergir de la RPC de cambio de fase:
 *
 *  1. **La cuenta de documentos es la de la RPC, textual.** Las tres `_*_doc_requirement_counts`
 *     son el CTE `doc_reqs` de `change_vehicle_state`, `change_china_unit_state` y
 *     `change_part_item_state`. Si alguien toca el filtro de una (qué estados cuentan, el formato,
 *     el borrado suave) y no la otra, falla acá.
 *  2. **El dato lo decide el evaluador de la RPC, no una copia.** Los tres `_*_phase_kept` llaman a
 *     `_vehicle_field_is_set` / `_china_unit_field_is_set` / `_part_item_field_is_set`.
 *  3. **Las tres RPC de cambio de fase y los tres evaluadores NO se tocan.**
 *  4. **Los triggers están donde tienen que estar**, con los eventos que tienen que tener, y el de
 *     `vehicle_documents` NO se dispara por `status` (un documento rechazado queda fuera de regla:
 *     H3). Las listas `UPDATE OF` de `vehicles` y `china_units` son exactamente las columnas que el
 *     evaluador lee de esas tablas.
 *  5. **El DELETE sin trigger es el que la API no puede hacer.** `china_unit_transport`,
 *     `china_unit_documents`, `part_items` y `part_item_documents` no tienen política de DELETE; si
 *     alguien la agrega, esto falla y obliga a decidir (y a poner el trigger).
 *  6. **Los documentos de China y de Repuestos tienen UNA puerta: la RPC de borrado suave.** No
 *     llevan trigger (sus tests de estructura fijan la lista exacta de triggers de la tabla, y el
 *     cliente sólo escribe `notes` y `status`): `delete_china_unit_document` y
 *     `delete_part_item_document` miden antes y después con la misma comprobación que el trigger.
 *     Si alguien le da al cliente otra forma de bajar la cuenta (un GRANT de `deleted_at`,
 *     `document_type_id` o `mime_type`), esto falla y obliga a decidir.
 *
 * La conducta —a5, ea5, ra5 y x2 rechazan, y lo que no tiene que frenar pasa— la mide
 * `pnpm verify:leaks`, bloque F35, contra la base.
 */

const MIGRATION = '20261004180000_phase_requirements_permanence.sql'
const migrationText = readMigration(MIGRATION)

/** Sin espacios ni saltos: compara el contenido, no el formato. */
const squash = (text: string) => text.replace(/\s+/g, '')

/**
 * El tramo del CTE que decide QUÉ archivos cuentan: del `count(` al `group by`. En la RPC el
 * parámetro se llama `p_to_state_id` y el alias de la cuenta es `as n_matching`; en la función
 * de H2 son `p_state_id` y la columna posicional.
 */
function countBlock(src: string): string {
  const start = src.indexOf('count(')
  const groupBy = src.indexOf('group by', start)
  expect(start, 'no hay count(…) en el cuerpo').toBeGreaterThanOrEqual(0)
  expect(groupBy, 'no hay group by tras el count').toBeGreaterThan(start)
  const end = src.indexOf('\n', groupBy)
  return squash(
    src
      .slice(start, end === -1 ? undefined : end)
      .replaceAll('p_to_state_id', 'p_state_id')
      .replace(/\)\s+as\s+n_matching/, ')'),
  )
}

const FLOWS = [
  {
    name: 'USA',
    rpc: 'change_vehicle_state',
    counts: '_vehicle_doc_requirement_counts',
    kept: '_vehicle_phase_kept',
    check: '_vehicle_phase_keep_check',
    evaluator: '_vehicle_field_is_set',
    // El umbral del requisito (20261008130000, umbral-por-requisito.sql-parity.test.ts): sólo USA lo tiene.
    rowThreshold: ', req.threshold_pct',
    entity: 'p_vehicle_id',
  },
  {
    name: 'China',
    rpc: 'change_china_unit_state',
    counts: '_china_unit_doc_requirement_counts',
    kept: '_china_unit_phase_kept',
    check: '_china_unit_phase_keep_check',
    evaluator: '_china_unit_field_is_set',
    rowThreshold: '',
    entity: 'p_unit_id',
  },
  {
    name: 'Repuestos',
    rpc: 'change_part_item_state',
    counts: '_part_item_doc_requirement_counts',
    kept: '_part_item_phase_kept',
    check: '_part_item_phase_keep_check',
    evaluator: '_part_item_field_is_set',
    rowThreshold: '',
    entity: 'p_item_id',
  },
] as const

describe.each(FLOWS)('H2 — $name', (flow) => {
  it('la cuenta de documentos es el CTE doc_reqs de la RPC de cambio de fase, textual', () => {
    const rpc = countBlock(sqlFunction(flow.rpc).src)
    const mine = countBlock(sqlFunction(flow.counts).src)
    expect(mine).toBe(rpc)
    // Y el piso es el mínimo del requisito, no un número escrito a mano.
    expect(squash(sqlFunction(flow.kept).src)).toContain(
      squash('dc.n_matching >= dc.min_files'),
    )
  })

  it('el snapshot de lo que se cumple llama al evaluador de la RPC y a la cuenta de documentos, sobre requisitos bloqueantes', () => {
    const src = sqlFunction(flow.kept).src
    expect(src).toContain(
      `public.${flow.evaluator}(${flow.entity}, req.field_key${flow.rowThreshold})`,
    )
    expect(src).toContain(`public.${flow.counts}(${flow.entity}, v_state)`)
    expect(src).toContain('and req.is_blocking')
    expect(src).toContain("and req.kind = 'field'")
    // Una sola vez: no hay un segundo evaluador escrito a mano.
    expect(src.split(`public.${flow.evaluator}(`).length - 1).toBe(1)
    expect(sqlFunction(flow.kept).securityDefiner).toBe(true)
    expect(sqlFunction(flow.kept).config).toContain('search_path=public')
  })

  it('la comprobación de «después» compara contra el snapshot, nombra la fase y rechaza con 23514', () => {
    const fn = sqlFunction(flow.check)
    expect(fn.securityDefiner).toBe(true)
    expect(fn.src).toContain(`public.${flow.kept}(${flow.entity})`)
    expect(fn.src).toContain('public._phase_keep_lost(p_before, v_after)')
    expect(fn.src).toContain('public._phase_keep_message(')
    expect(fn.src).toContain("using errcode = '23514'")
  })

  it('el cuerpo de la RPC de cambio de fase y el del evaluador no se redefinen en la migración de H2', () => {
    for (const fn of [flow.rpc, flow.evaluator]) {
      expect(
        migrationText,
        `${MIGRATION} no puede redefinir ${fn}`,
      ).not.toMatch(
        new RegExp(
          `CREATE\\s+(OR\\s+REPLACE\\s+)?FUNCTION\\s+(public\\.)?${fn}\\b`,
          'i',
        ),
      )
    }
    // La RPC sigue diciendo que SÓLO al entrar: H2 no la tocó, vive en los triggers.
    expect(sqlFunction(flow.rpc).src).toContain('ENTRAR')
  })
})

describe('H2 — lo que sólo es de Repuestos y de USA', () => {
  it('un repuesto sólo evalúa sus datos item.* (los project.* son hechos de otras tablas) y no los que están en stock', () => {
    const src = sqlFunction('_part_item_phase_kept').src
    expect(src).toContain("left(req.field_key, 5) = 'item.'")
    expect(src).toContain('i.surplus_at is null')
  })

  it('un vehículo no evalúa «Chapería pagada (umbral)»: un hecho de los pagos, que queda fuera de regla (H3), como los project.* de repuestos', () => {
    expect(sqlFunction('_vehicle_phase_kept').src).toContain(
      "and req.field_key <> 'bodywork.threshold_paid'",
    )
  })

  it('un vehículo en la papelera o borrado no tiene fase que mantener', () => {
    expect(sqlFunction('_vehicle_phase_kept').src).toContain(
      'v.deleted_at is null',
    )
  })

  it('cambiar de fase no es vaciar: si la fase cambió entre antes y después, no hay nada que comparar', () => {
    const src = sqlFunction('_phase_keep_lost').src
    expect(src).toContain(
      "(v_before -> 'state') is distinct from (p_after -> 'state')",
    )
  })

  it('el mensaje nombra la entidad, la fase y el requisito, y dice que no se guardó nada', () => {
    const src = sqlFunction('_phase_keep_message').src
    expect(src).toContain(
      'está en «%s», que %s: no se puede %s mientras siga en esa fase',
    )
    expect(src).toContain('No se guardó el cambio.')
  })
})

describe('H2 — los triggers', () => {
  const TRIGGERS: {
    name: string
    table: string
    timing: 'BEFORE' | 'AFTER'
    events: string[]
    fn: string
  }[] = (['b', 'a'] as const).flatMap((s) => {
    const timing = s === 'b' ? 'BEFORE' : 'AFTER'
    const suffix = s === 'b' ? 'before' : 'after'
    return [
      {
        name: `trg_vehicle_transport_phase_keep_${s}`,
        table: 'vehicle_transport',
        timing,
        events: ['UPDATE', 'DELETE'],
        fn: `vehicle_phase_keep_${suffix}`,
      },
      // Paso 3b de chapería (20261008140000): el presupuesto y el chapista que la fase pide.
      {
        name: `trg_vehicle_bodywork_phase_keep_${s}`,
        table: 'vehicle_bodywork',
        timing,
        events: ['UPDATE', 'DELETE'],
        fn: `vehicle_phase_keep_${suffix}`,
      },
      {
        name: `trg_vehicles_phase_keep_${s}`,
        table: 'vehicles',
        timing,
        events: ['UPDATE'],
        fn: `vehicle_phase_keep_${suffix}`,
      },
      {
        name: `trg_vehicle_documents_phase_keep_${s}`,
        table: 'vehicle_documents',
        timing,
        events: ['UPDATE'],
        fn: `vehicle_phase_keep_${suffix}`,
      },
      {
        name: `trg_vehicle_documents_phase_keep_del_${s}`,
        table: 'vehicle_documents',
        timing,
        events: ['DELETE'],
        fn: `vehicle_phase_keep_${suffix}`,
      },
      {
        name: `trg_china_unit_transport_phase_keep_${s}`,
        table: 'china_unit_transport',
        timing,
        events: ['UPDATE'],
        fn: `china_unit_phase_keep_${suffix}`,
      },
      {
        name: `trg_china_units_phase_keep_${s}`,
        table: 'china_units',
        timing,
        events: ['UPDATE'],
        fn: `china_unit_phase_keep_${suffix}`,
      },
      {
        name: `trg_part_items_phase_keep_${s}`,
        table: 'part_items',
        timing,
        events: ['UPDATE'],
        fn: `part_item_phase_keep_${suffix}`,
      },
    ]
  })

  it.each(TRIGGERS)(
    '$name: $timing $events en $table, ejecuta $fn y está habilitado',
    (t) => {
      const trigger = sqlTrigger(t.name)
      expect(trigger.table).toBe(t.table)
      expect(trigger.timing).toBe(t.timing)
      expect([...trigger.events].sort()).toEqual([...t.events].sort())
      expect(trigger.execFunction).toBe(t.fn)
      expect(trigger.enabled).toBe(true)
    },
  )

  it('el BEFORE y el AFTER de cada flujo usan la misma variable local, el AFTER delega en la comprobación, y sólo corren fuera de otro trigger', () => {
    for (const [prefix, flag] of [
      ['vehicle', 'phase_keep.v_'],
      ['china_unit', 'phase_keep.c_'],
      ['part_item', 'phase_keep.p_'],
    ] as const) {
      const before = sqlFunction(`${prefix}_phase_keep_before`)
      const after = sqlFunction(`${prefix}_phase_keep_after`)
      expect(before.src).toContain(`'${flag}'`)
      expect(after.src).toContain(`'${flag}'`)
      expect(after.src).toContain(`public._${prefix}_phase_keep_check(`)
      // Un SET NULL o un CASCADE corren dentro de otro trigger (profundidad > 1): no es «vaciar».
      expect(before.src).toContain('pg_trigger_depth() = 1')
      expect(after.src).toContain('pg_trigger_depth() > 1')
      expect(before.securityDefiner).toBe(true)
      expect(after.securityDefiner).toBe(true)
    }
  })

  it('el trigger de vehicle_documents NO se dispara por status: un documento rechazado en la revisión queda fuera de regla (H3)', () => {
    const when = [
      ...migrationText.matchAll(
        /ON public\.vehicle_documents\s+FOR EACH ROW\s+WHEN \(([^)]*)\)\s+EXECUTE/g,
      ),
    ].map((m) => m[1] ?? '')
    expect(when.length, 'no encontré el WHEN de vehicle_documents').toBe(2)
    for (const w of when) {
      expect(w).not.toMatch(/status/)
      // Las columnas de las que depende la cuenta: borrado suave, tipo, formato y de quién es.
      expect(w).toContain('deleted_at')
      expect(w).toContain('document_type_id')
      expect(w).toContain('mime_type')
      expect(w).toContain('vehicle_id')
    }
  })

  it('el UPDATE OF de vehicles y de china_units son exactamente las columnas que el evaluador lee de esas tablas', () => {
    const columnsRead = (fn: string, alias: string, ignore: string[]) =>
      [
        ...new Set(
          [
            ...sqlFunction(fn).src.matchAll(
              new RegExp(`\\b${alias}\\.(\\w+)`, 'g'),
            ),
          ].map((m) => m[1]!),
        ),
      ]
        .filter((c) => !ignore.includes(c))
        .sort()
    // _vehicle_field_is_set: `v` es vehicles (id y deleted_at son del WHERE, no de un dato).
    expect(
      columnsRead('_vehicle_field_is_set', 'v', ['id', 'deleted_at']),
    ).toEqual(['current_lead_id', 'vin'])
    expect(migrationText).toContain(
      'BEFORE UPDATE OF vin, current_lead_id ON public.vehicles',
    )
    // _china_unit_field_is_set: `u` es china_units.
    expect(columnsRead('_china_unit_field_is_set', 'u', ['id'])).toEqual([
      'vin',
    ])
    expect(migrationText).toContain(
      'BEFORE UPDATE OF vin ON public.china_units',
    )
  })

  it('el DELETE sin trigger es el que la API no puede hacer: esas tablas no tienen política de DELETE (ni FOR ALL)', () => {
    for (const table of [
      'china_unit_transport',
      'china_unit_documents',
      'part_items',
      'part_item_documents',
    ]) {
      const writers = tablePolicies(table).filter((p) =>
        ['DELETE', 'ALL'].includes(p.command),
      )
      expect(
        writers.map((p) => p.name),
        `${table} ganó una política que permite borrar: H2 necesita un trigger de DELETE (ver ${MIGRATION})`,
      ).toEqual([])
    }
  })
})

describe('H2 — los documentos de China y de Repuestos: una sola puerta', () => {
  it.each([
    {
      rpc: 'delete_china_unit_document',
      kept: '_china_unit_phase_kept',
      check: '_china_unit_phase_keep_check',
      id: 'v_unit',
    },
    {
      rpc: 'delete_part_item_document',
      kept: '_part_item_phase_kept',
      check: '_part_item_phase_keep_check',
      id: 'v_item',
    },
  ])(
    '$rpc mide antes del UPDATE y comprueba después, con lo de siempre intacto',
    ({ rpc, kept, check, id }) => {
      const { src, securityDefiner, config } = sqlFunction(rpc)
      expect(securityDefiner).toBe(true)
      expect(config).toContain('search_path=public')
      // El snapshot va ANTES del UPDATE y la comprobación DESPUÉS.
      const before = src.indexOf(`public.${kept}(${id})`)
      const update = src.indexOf(
        'set deleted_at = now(), deleted_by = auth.uid()',
      )
      const after = src.indexOf(`public.${check}(${id}, v_before)`)
      expect(before).toBeGreaterThan(-1)
      expect(update).toBeGreaterThan(before)
      expect(after).toBeGreaterThan(update)
      // Lo que ya fijan sus tests de estructura: sigue siendo borrado suave y nada más.
      expect(src).not.toMatch(/delete from/i)
      expect(src).not.toMatch(/storage\./)
      expect(src).toContain("errcode = '42501'")
      expect(src).toContain("errcode = '23503'")
    },
  )

  it('el cliente sólo escribe `notes` y `status` de esos documentos: no tiene otra forma de bajar la cuenta', () => {
    for (const table of ['china_unit_documents', 'part_item_documents']) {
      expect(
        columnUpdateGrants(table),
        `${table} le dio a authenticated otra columna de UPDATE: H2 necesita un trigger sobre esa tabla (ver ${MIGRATION})`,
      ).toEqual(['notes', 'status'])
    }
  })
})

describe('H2 — aditiva y cerrada a anon', () => {
  it('es una sola transacción, sin tabla, columna ni política nuevas', () => {
    expect(migrationText).toMatch(/^BEGIN;$/m)
    expect(migrationText).toMatch(/^COMMIT;$/m)
    expect(migrationText).not.toMatch(
      /CREATE\s+TABLE|ALTER\s+TABLE|CREATE\s+POLICY|ALTER\s+POLICY|DROP\s/i,
    )
  })

  it('ninguna de las funciones nuevas la ejecutan anon ni authenticated; las dos RPC de borrado repiten su REVOKE a anon y siguen en authenticated', () => {
    const fns = [
      '_vehicle_doc_requirement_counts(uuid, uuid)',
      '_china_unit_doc_requirement_counts(uuid, uuid)',
      '_part_item_doc_requirement_counts(uuid, uuid)',
      '_vehicle_phase_kept(uuid)',
      '_china_unit_phase_kept(uuid)',
      '_part_item_phase_kept(uuid)',
      '_vehicle_phase_keep_check(uuid, text)',
      '_china_unit_phase_keep_check(uuid, text)',
      '_part_item_phase_keep_check(uuid, text)',
      '_phase_keep_merge(text, jsonb)',
      '_phase_keep_lost(text, jsonb)',
      '_phase_keep_message(text, text, text, text[], text[])',
      'vehicle_phase_keep_before()',
      'vehicle_phase_keep_after()',
      'china_unit_phase_keep_before()',
      'china_unit_phase_keep_after()',
      'part_item_phase_keep_before()',
      'part_item_phase_keep_after()',
    ]
    for (const fn of fns) {
      for (const role of ['PUBLIC', 'anon', 'authenticated']) {
        expect(migrationText).toContain(
          `REVOKE ALL ON FUNCTION public.${fn} FROM ${role};`,
        )
      }
    }
    for (const fn of [
      'delete_china_unit_document(uuid)',
      'delete_part_item_document(uuid)',
    ]) {
      expect(migrationText).toContain(
        `REVOKE ALL ON FUNCTION public.${fn} FROM anon;`,
      )
      expect(migrationText).toContain(
        `GRANT ALL ON FUNCTION public.${fn} TO authenticated;`,
      )
    }
  })
})
