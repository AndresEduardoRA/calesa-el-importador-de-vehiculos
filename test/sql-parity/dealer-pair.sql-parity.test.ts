import { describe, expect, it } from 'vitest'

import {
  DEALER_PAIR_LIFECYCLE_COLUMNS,
  DEALER_PAIR_PER_CONTAINER_COLUMNS,
  DEALER_PAIR_SHARED_COLUMNS,
  DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
} from '../../src/features/cotizaciones/dealer/lib/dealer-pair-columns'

import {
  dealerPairProbe,
  readMigration,
  sqlCheckConstraint,
  sqlFunction,
  sqlTrigger,
} from './catalog'

/**
 * La pareja 20/40 pies de la Compra dealer USA, parte P1 (docs/dealer-pareja.md
 * §1, §1.2, §3.3, §8 y §11). Dos capas, como `trash-triggers`:
 *
 *  1. El TEXTO: las listas de columnas del trigger y de la RPC son las de
 *     TypeScript (`DEALER_PAIR_*_COLUMNS`) — un `CREATE OR REPLACE` en plpgsql
 *     no valida columnas al crear, así que una lista que se separa de la otra
 *     sólo explota en producción—, los dos CHECK, los tres triggers
 *     diferibles con su `WHEN`, el ACL y `quotes_set_updated_at`.
 *  2. El COMPORTAMIENTO, que mide `dealer-pair-probe.ts`.
 *
 * No necesita una base levantada: lee el catálogo congelado.
 */

const FILE = '20261104120000_dealer_pareja.sql'

/** Las comillas simples de un `ARRAY['a', 'b', …]` o `array['a', …]` del cuerpo. */
function arrayLiterals(src: string, name: string): string[] {
  const m = new RegExp(
    `${name}\\s+constant\\s+text\\[\\]\\s*:=\\s*ARRAY\\[([^\\]]*)\\]`,
    'i',
  ).exec(src)
  if (!m) {
    throw new Error(
      `No se encontró «${name} constant text[] := ARRAY[…]» en el cuerpo.`,
    )
  }
  return [...(m[1] as string).matchAll(/'([^']+)'/g)].map((x) => x[1] as string)
}

/** Las columnas de un `UPDATE … SET col = r.col`, en el orden del cuerpo. */
function sharedAssignments(src: string): string[] {
  return [...src.matchAll(/^\s+(\w+)\s*=\s*r\.(\w+),?\s*$/gm)].map((m) => {
    expect(m[1], 'la columna asignada y la de r tienen que coincidir').toBe(
      m[2],
    )
    return m[1] as string
  })
}

/** Las cinco por contenedor: `col = (p_per_container -> q.dealer_container::text ->> 'col')::numeric`. */
function perContainerAssignments(src: string): string[] {
  return [
    ...src.matchAll(
      /^\s+(\w+)\s*=\s*\(p_per_container -> q\.dealer_container::text ->> '(\w+)'\)::numeric,?\s*$/gm,
    ),
  ].map((m) => {
    expect(
      m[1],
      'la columna asignada y la clave del jsonb tienen que coincidir',
    ).toBe(m[2])
    return m[1] as string
  })
}

describe('las listas de columnas de la pareja son las mismas en SQL y en TypeScript', () => {
  it('quotes_check_dealer_pair compara exactamente DEALER_PAIR_SHARED_COLUMNS', () => {
    const { src } = sqlFunction('quotes_check_dealer_pair')
    expect(arrayLiterals(src, 'v_shared')).toEqual([
      ...DEALER_PAIR_SHARED_COLUMNS,
    ])
  })

  it('update_dealer_quote_pair exige y escribe exactamente las compartidas menos el ciclo de vida', () => {
    const { src } = sqlFunction('update_dealer_quote_pair')
    expect(arrayLiterals(src, 'v_shared_keys')).toEqual([
      ...DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
    ])
    expect(sharedAssignments(src)).toEqual([
      ...DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
    ])
    expect(DEALER_PAIR_WRITTEN_SHARED_COLUMNS).toEqual(
      DEALER_PAIR_SHARED_COLUMNS.filter(
        (c) =>
          !(DEALER_PAIR_LIFECYCLE_COLUMNS as readonly string[]).includes(c),
      ),
    )
  })

  it('y por contenedor, las cinco de DEALER_PAIR_PER_CONTAINER_COLUMNS', () => {
    const { src } = sqlFunction('update_dealer_quote_pair')
    expect(arrayLiterals(src, 'v_container_keys')).toEqual([
      ...DEALER_PAIR_PER_CONTAINER_COLUMNS,
    ])
    expect(perContainerAssignments(src)).toEqual([
      ...DEALER_PAIR_PER_CONTAINER_COLUMNS,
    ])
  })

  it('la RPC nunca escribe identidad ni ciclo de vida', () => {
    const { src } = sqlFunction('update_dealer_quote_pair')
    const code = src
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
    for (const col of [
      'import_source',
      'dealer_container',
      'dealer_pair_id',
      'created_by',
      'created_at',
      'kind',
      'status',
      'deleted_at',
      'trash_batch_id',
    ]) {
      expect(code, col).not.toMatch(new RegExp(`^\\s+${col}\\s*=`, 'm'))
    }
  })
})

describe('el esquema de la pareja', () => {
  it('dealer_pair_id y dealer_destination sólo existen en una dealer', () => {
    expect(sqlCheckConstraint('quotes_dealer_pair_chk').definition).toBe(
      "CHECK (dealer_pair_id IS NULL OR import_source = 'dealer'::text)",
    )
    expect(sqlCheckConstraint('quotes_dealer_destination_chk').definition).toBe(
      "CHECK (dealer_destination IS NULL OR import_source = 'dealer'::text)",
    )
  })

  it('el índice único es parcial: como mucho un 20 y un 40 por pareja, y sólo las emparejadas', () => {
    expect(dealerPairProbe().catalog.uniqueIndex).toBe(
      'CREATE UNIQUE INDEX quotes_dealer_pair_container_key ON public.quotes USING btree (dealer_pair_id, dealer_container) WHERE (dealer_pair_id IS NOT NULL)',
    )
  })

  it('el índice del listado va en el mismo sentido que el ORDER BY de /cotizaciones y es parcial', () => {
    // Si el sentido de una clave cambia, el planificador agrega un Incremental Sort y la página 1 vuelve a leer de más.
    // El ORDER BY de la aplicación vive en queries/quote-list-order.ts; su test fija las mismas cuatro claves.
    expect(dealerPairProbe().catalog.listOrderIndex).toBe(
      'CREATE INDEX quotes_list_order_idx ON public.quotes USING btree (created_at DESC, dealer_pair_id DESC NULLS LAST, dealer_container, id DESC) WHERE (deleted_at IS NULL)',
    )
  })

  it('quotes_check_dealer_pair no tiene EXECUTE para authenticated ni anon, y el chequeo corre igual', () => {
    const { catalog, cases } = dealerPairProbe()
    expect(catalog.checkFnExecute).toEqual({
      authenticated: false,
      anon: false,
    })
    // Los casos de la sonda escriben como `authenticated` (set local role): si el diferido necesitara el EXECUTE,
    // el alta en bloque fallaría con 42501 y la sola fila no caería con 23514.
    expect(cases['insert/block']?.sqlstate).toBeNull()
    expect(cases['insert/single']?.sqlstate).toBe('23514')
  })

  it('no hay FK de dealer_pair_id: nada que clasificar en la papelera', () => {
    const sql = readMigration(FILE)
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
    expect(sql).not.toMatch(/dealer_pair_id[^;,]*\bREFERENCES\b/i)
    expect(sql).not.toMatch(/FOREIGN KEY\s*\(\s*dealer_pair_id/i)
  })
})

describe('los tres triggers del chequeo son diferibles y con WHEN', () => {
  const EXPECTED = {
    trg_quotes_dealer_pair_ins: {
      events: ['INSERT'],
      when: 'WHEN (new.dealer_pair_id IS NOT NULL)',
    },
    trg_quotes_dealer_pair_upd: {
      events: ['UPDATE'],
      when: 'WHEN (old.dealer_pair_id IS NOT NULL OR new.dealer_pair_id IS NOT NULL)',
    },
    trg_quotes_dealer_pair_del: {
      events: ['DELETE'],
      when: 'WHEN (old.dealer_pair_id IS NOT NULL)',
    },
  } as const

  it.each(Object.entries(EXPECTED))('%s', (name, want) => {
    expect(sqlTrigger(name)).toEqual({
      table: 'quotes',
      timing: 'AFTER',
      events: want.events,
      execFunction: 'quotes_check_dealer_pair',
      enabled: true,
    })
    const { catalog } = dealerPairProbe()
    expect(catalog.triggerFlags[name]).toEqual({
      deferrable: true,
      initiallyDeferred: true,
      internal: false,
    })
    // AFTER … FOR EACH ROW WHEN (…): el WHEN se evalúa al momento de la fila, no al commit.
    expect(catalog.triggers[name]).toContain(
      'DEFERRABLE INITIALLY DEFERRED FOR EACH ROW',
    )
    expect(catalog.triggers[name]).toContain(want.when)
  })

  it('son exactamente tres, y quotes_check_dealer_pair es DEFINER con search_path vacío', () => {
    expect(Object.keys(dealerPairProbe().catalog.triggers).sort()).toEqual(
      Object.keys(EXPECTED).sort(),
    )
    const fn = sqlFunction('quotes_check_dealer_pair')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toEqual(['search_path=""'])
  })
})

describe('quotes_set_updated_at: updated_at es la última edición de contenido', () => {
  const EXEMPT = [
    'deleted_at',
    'deleted_by',
    'trash_batch_id',
    'favorites_count',
    'reports_count',
    'view_count',
    'last_viewed_at',
    'reported_by',
    'reported_at',
    'report_reason',
  ] as const

  it('nombra las diez columnas exentas, las tres de la papelera como literal', () => {
    const { src } = sqlFunction('quotes_set_updated_at')
    for (const col of EXEMPT) {
      expect(src, col).toContain(`'${col}'`)
    }
  })

  it('es la misma lista que ignora log_quote_revision (sin los tres campos heredados del reporte)', () => {
    const { src } = sqlFunction('log_quote_revision')
    for (const col of [
      'favorites_count',
      'reports_count',
      'view_count',
      'last_viewed_at',
    ]) {
      expect(src, col).toContain(`'${col}'`)
    }
  })

  it('por comportamiento: favorito, reporte y vista no mueven updated_at; invalidar sí', () => {
    const p = dealerPairProbe()
    for (const row of p.pairs['p6/afterFavorite'] ?? []) {
      expect(row.updatedAtMoved).toBe(false)
    }
    for (const row of p.pairs['p6/afterReport'] ?? []) {
      expect(row.updatedAtMoved).toBe(false)
    }
    for (const row of p.pairs['p1/afterViewCount'] ?? []) {
      expect(row.updatedAtMoved).toBe(false)
    }
    for (const row of p.pairs['p3/afterInvalid'] ?? []) {
      expect(row.updatedAtMoved).toBe(true)
    }
  })
})

describe('update_dealer_quote_pair', () => {
  it('es INVOKER (la política «quotes: editar» autoriza) con search_path=public', () => {
    const fn = sqlFunction('update_dealer_quote_pair')
    expect(fn.securityDefiner).toBe(false)
    expect(fn.config).toEqual(['search_path=public'])
    expect(fn.args).toBe(
      'p_pair_id uuid, p_expected_updated_at timestamp with time zone, p_shared jsonb, p_per_container jsonb',
    )
  })

  it('bloquea las dos filas en orden de id y escribe en UNA sentencia (corre también con restricciones inmediatas)', () => {
    const { src } = sqlFunction('update_dealer_quote_pair')
    expect(src).toMatch(/ORDER BY id FOR UPDATE/)
    expect(src.match(/^\s*UPDATE quotes q SET/gm)).toHaveLength(1)
    expect(src).toMatch(/using errcode = 'PT409'/)
  })

  it('por comportamiento: PT409 con el token viejo, 42501 al que no es autor ni admin, anon no la ejecuta', () => {
    const { cases } = dealerPairProbe()
    expect(cases['rpc/stale']?.sqlstate).toBe('PT409')
    expect(cases['rpc/stale']?.message).toMatch(/cambió en otra pestaña/)
    expect(cases['rpc/replayWithOldToken']?.sqlstate).toBe('PT409')
    expect(cases['rpc/notAuthor']?.sqlstate).toBe('42501')
    expect(cases['rpc/anon']?.sqlstate).toBe('42501')
    expect(cases['rpc/notFound']?.message).toBe('cotización no encontrada')
    // El autor y un admin pasan con el token bueno, y el que devolvió la RPC sirve para el siguiente guardado.
    expect(cases['rpc/admin']?.sqlstate).toBeNull()
    expect(cases['rpc/withReturnedToken']?.sqlstate).toBeNull()
  })

  it('un cuerpo mal formado es 22023, no un conflicto', () => {
    const { cases } = dealerPairProbe()
    for (const key of [
      'rpc/missingSharedKey',
      'rpc/extraSharedKey',
      'rpc/missingContainer',
    ]) {
      expect(cases[key]?.sqlstate, key).toBe('22023')
    }
  })

  it('el guardado deja lo compartido igual en las dos y lo de cada contenedor distinto, con el mismo updated_at', () => {
    const p = dealerPairProbe()
    const [r20, r40] = p.pairs['p4/afterRpc'] ?? []
    expect(r20?.container).toBe(20)
    expect(r40?.container).toBe(40)
    for (const field of ['title', 'auction', 'destination'] as const) {
      expect(r20?.[field], field).toBe(r40?.[field])
    }
    expect(r20).toMatchObject({
      title: 'nuevo título',
      auction: 70000,
      destination: 'Miami',
      transport: 9600,
      hybridExport: 1200,
      totalUsd: 100000,
    })
    expect(r40).toMatchObject({
      transport: 5800,
      hybridExport: 600,
      totalUsd: 60000,
    })
    expect(p.distinctUpdatedAt.p4).toBe(1)
    expect(p.rpcResult).toEqual({
      keys: ['ids', 'updated_at'],
      idKeys: ['20', '40'],
      idsAreTheRows: true,
      updatedAtIsTheRows: true,
    })
  })

  it('la RPC y los dos CHECK están en la migración con su REVOKE estático', () => {
    const sql = readMigration(FILE)
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.update_dealer_quote_pair\(uuid, timestamptz, jsonb, jsonb\) FROM anon;/,
    )
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.quotes_check_dealer_pair\(\) FROM anon;/,
    )
  })
})

describe('la migración del listado (P2)', () => {
  it('el REVOKE a authenticated y el índice están en 20261104130000 con la función nombrada completa', () => {
    const sql = readMigration('20261104130000_dealer_pareja_listado.sql')
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.quotes_check_dealer_pair\(\) FROM authenticated;/,
    )
    expect(sql).toMatch(
      /CREATE INDEX quotes_list_order_idx ON public\.quotes\s+\(created_at DESC, dealer_pair_id DESC NULLS LAST, dealer_container, id DESC\)\s+WHERE deleted_at IS NULL;/,
    )
  })
})

describe('el chequeo «0 o 2 filas iguales»', () => {
  it('el alta en bloque pasa; una sola, dos de 20, una compartida distinta o el destino distinto fallan', () => {
    const { cases } = dealerPairProbe()
    expect(cases['insert/block']?.sqlstate).toBeNull()
    expect(cases['insert/destinationEqual']?.sqlstate).toBeNull()
    expect(cases['insert/single']?.sqlstate).toBe('23514')
    expect(cases['insert/single']?.message).toBe(
      'Una cotización dealer en pareja no puede quedar sola ni distinta de su par',
    )
    expect(cases['insert/twoOf20']?.sqlstate).toBe('23505')
    expect(cases['insert/thirdOf40']?.sqlstate).toBe('23505')
    expect(cases['insert/sharedDiffers']?.sqlstate).toBe('23514')
    expect(cases['insert/sharedDiffers']?.detail).toMatch(/auction/)
    expect(cases['insert/destinationDiffers']?.sqlstate).toBe('23514')
    expect(cases['insert/destinationDiffers']?.detail).toMatch(
      /dealer_destination/,
    )
  })

  it('los CHECK frenan la pareja y el destino en un origen que no es dealer; la RLS de alta sigue por fila', () => {
    const { cases } = dealerPairProbe()
    expect(cases['insert/pairOnNonDealer']?.message).toMatch(
      /quotes_dealer_pair_chk/,
    )
    expect(cases['insert/destinationOnNonDealer']?.message).toMatch(
      /quotes_dealer_destination_chk/,
    )
    expect(cases['insert/forAnotherAuthor']?.sqlstate).toBe('42501')
  })

  it('es DIFERIDO: dos sentencias que juntas dejan la pareja entera pasan; una fila sola cae al volver a inmediato', () => {
    const { cases } = dealerPairProbe()
    expect(cases['deferred/twoStatements']?.sqlstate).toBeNull()
    expect(cases['deferred/loneRow']?.sqlstate).toBe('23514')
  })

  it('un UPDATE de una compartida en una sola fila falla; en las dos, pasa; lo de cada contenedor pasa', () => {
    const { cases } = dealerPairProbe()
    for (const key of [
      'update/sharedOneRow',
      'update/statusOneRow',
      'update/destinationOneRow',
    ]) {
      expect(cases[key]?.sqlstate, key).toBe('23514')
    }
    expect(cases['update/sharedBothRows']?.sqlstate).toBeNull()
    expect(cases['update/perContainerOneRow']?.sqlstate).toBeNull()
    expect(cases['update/viewCount']?.sqlstate).toBeNull()
  })

  it('una fila emparejada no cambia de pareja ni de contenedor (el contenedor lo frena el índice único)', () => {
    const { cases } = dealerPairProbe()
    expect(cases['update/pairChange']?.sqlstate).toBe('23514')
    expect(cases['update/pairToNull']?.sqlstate).toBe('23514')
    expect(cases['update/containerChange']?.sqlstate).toBe('23505')
  })

  it('borrar una sola falla; borrar las dos pasa', () => {
    const { cases } = dealerPairProbe()
    expect(cases['delete/oneRow']?.sqlstate).toBe('23514')
    expect(cases['delete/bothRows']?.sqlstate).toBeNull()
  })
})

describe('borrar e invalidar van con la pareja junta', () => {
  it('delete_quote sobre una emparejada borra las dos, sólo autor/admin/owner', () => {
    const p = dealerPairProbe()
    expect(p.cases['deleteQuote/otherAdvisor']?.message).toBe(
      'sin permiso para eliminar esta cotización',
    )
    expect(p.cases['deleteQuote/pair']?.sqlstate).toBeNull()
    expect(p.pairs['p2/afterDeleteQuote']).toEqual([])
    expect(p.cases['deleteQuote/again']?.message).toBe(
      'cotización no encontrada',
    )
  })

  it('los frenos de siempre miran las dos filas y nombran el contenedor que frena', () => {
    const p = dealerPairProbe()
    expect(p.cases['deleteQuote/chatBlocks40']?.message).toBe(
      'No se puede eliminar una cotización referenciada en un chat (la de 40 pies).',
    )
    expect(p.cases['deleteQuote/invoiceBlocks20']?.message).toBe(
      'No se puede eliminar una cotización con comprobantes emitidos (la de 20 pies).',
    )
    // Frenada, la pareja queda entera.
    expect(p.pairs['p5/afterBlocked']?.map((r) => r.container)).toEqual([
      20, 40,
    ])
  })

  it('set_quote_status cambia las dos, y sólo lo hace admin/owner', () => {
    const p = dealerPairProbe()
    expect(p.cases['status/asAdvisor']?.message).toBe(
      'sin permiso para cambiar estado de cotización',
    )
    expect(p.pairs['p3/afterInvalid']?.map((r) => r.status)).toEqual([
      'invalid',
      'invalid',
    ])
    expect(p.pairs['p3/afterReactivate']?.map((r) => r.status)).toEqual([
      'active',
      'active',
    ])
    expect(p.distinctUpdatedAt.p3).toBe(1)
    expect(p.cases['status/badStatus']?.message).toBe(
      'estado inválido: cualquiera',
    )
    expect(p.cases['status/notFound']?.message).toBe('cotización no encontrada')
  })

  it('favorito y reporte son por fila: la otra no cambia', () => {
    const p = dealerPairProbe()
    expect(p.pairs['p6/afterFavorite']?.map((r) => r.favorites)).toEqual([1, 0])
    expect(p.pairs['p6/afterReport']?.map((r) => r.reports)).toEqual([0, 1])
    expect(p.pairs['p6/afterReport']?.map((r) => r.status)).toEqual([
      'active',
      'active',
    ])
  })

  it('las ramas de la pareja son tempranas: el resto del cuerpo de delete_quote y set_quote_status queda', () => {
    const del = sqlFunction('delete_quote').src
    expect(del).toMatch(
      /IF v_pair IS NOT NULL THEN[\s\S]*RETURN;\s*END IF;[\s\S]*SIN filtrar por `voided_at`/,
    )
    expect(del).toContain(
      'No se puede eliminar una cotización con comprobantes emitidos.',
    )
    expect(del).toContain(
      'No se puede eliminar una cotización referenciada en un chat.',
    )
    const st = sqlFunction('set_quote_status').src
    expect(st).toMatch(
      /if v_pair is not null then[\s\S]*return;\s*end if;\s*update quotes set status/,
    )
  })
})

describe('una dealer suelta y las tres rutas viejas no cambian', () => {
  it('la suelta se crea, se edita (también el contenedor), se invalida y se borra sola', () => {
    const p = dealerPairProbe()
    for (const key of [
      'suelta/insert',
      'suelta/updateTitle',
      'suelta/updateContainer',
      'suelta/status',
      'suelta/delete',
    ]) {
      expect(p.cases[key]?.sqlstate, key).toBeNull()
    }
    expect(
      p.pairs['suelta/afterStatus']?.map((r) => [r.title, r.status]),
    ).toEqual([
      ['suelta control', 'active'],
      ['suelta objetivo', 'invalid'],
    ])
    expect(p.pairs['suelta/afterDelete']?.map((r) => r.title)).toEqual([
      'suelta control',
    ])
  })

  it.each(['usa', 'china', 'office'] as const)(
    '%s: favorito, reporte, invalidar y borrar afectan sólo su fila, con los contadores y estados de siempre',
    (origin) => {
      const o = dealerPairProbe().origins[origin]
      expect(o.afterFavorite).toEqual({
        favorites: 1,
        status: 'active',
        updatedAtMoved: false,
        controlFavorites: 0,
      })
      expect(o.afterReport).toEqual({
        reports: 1,
        reportedBy: true,
        status: 'active',
        updatedAtMoved: false,
        controlReports: 0,
      })
      expect(o.afterInvalid).toEqual({
        target: 'invalid',
        control: 'active',
        updatedAtMoved: true,
      })
      expect(o.afterDelete).toEqual({ targetGone: true, controlStays: true })
    },
  )
})
