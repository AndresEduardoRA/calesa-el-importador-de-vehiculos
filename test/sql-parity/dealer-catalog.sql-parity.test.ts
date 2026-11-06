import { describe, expect, it } from 'vitest'

import {
  DEALER_VEHICLES_MAX_PAGE,
  DEALER_VEHICLES_PAGE_SIZE,
  DEALER_VEHICLE_MAX_IMAGES,
  DEALER_VEHICLE_TYPES,
} from '../../src/features/catalogo/lib/dealer-vehicle-limits'
import type { VehicleType } from '../../src/features/cotizaciones/usa/types'
import { dealerPriceMatches } from '../../src/features/catalogo/lib/dealer-filters'

import {
  DEALER_FILTER_INDEXES,
  DEALER_FILTER_PAGINATIONS,
  DEALER_PRICE_PROBE_CASES,
  DEALER_PRICE_PROBE_ROWS,
  DEALER_SEARCH_SIGNATURE,
} from './dealer-catalog-probe'
import {
  dealerCatalogProbe,
  readMigration,
  sqlCheckConstraint,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePolicies,
} from './catalog'

/**
 * El catálogo de vehículos de la Compra dealer USA, parte D1 (docs/catalogo-dealer.md
 * §1, §7, §8 y §11). Dos capas, como `dealer-pair.sql-parity.test.ts`:
 *
 *  1. El TEXTO: el mecanismo de permisos es el de `catalog_vehicles` (por rol, sin
 *     clave) más `NOT is_blocked`; cada constante de TypeScript tiene su gemela en
 *     SQL; las dos funciones de la pareja conservan su cuerpo salvo una columna; los
 *     `REVOKE` de la migración nueva, que la red de `anon` lee sobre el texto.
 *  2. El COMPORTAMIENTO, que mide `dealer-catalog-probe.ts` con cada actor del seed.
 *
 * No necesita una base levantada: lee el catálogo congelado.
 */

const FILE = '20261105120000_catalogo_dealer.sql'
const PAIR_FILE = '20261104120000_dealer_pareja.sql'
const TYPE_FILE = '20261105135000_catalogo_dealer_tipo.sql'
const PRICES_FILE = '20261105136000_dealer_precio_nuevo_usado.sql'
const FILTERS_FILE = '20261105138000_dealer_filtros_ficha.sql'

/** El predicado de rol que comparten China y dealer (P2: dueño y admin). */
const ROLE_PREDICATE =
  "get_my_role() = ANY (ARRAY['admin'::user_role, 'owner'::user_role])"
const NOT_BLOCKED = 'NOT COALESCE'

/**
 * Las de dealer envuelven la función en `(SELECT …)` para evaluarla una vez por consulta y las de China no
 * (`get_my_role() = ANY …` suelto): Postgres las deparsea distinto. Para comparar el MECANISMO se desenvuelve.
 */
function unwrapRole(text: string | null): string {
  return (text ?? '').replace(
    '( SELECT get_my_role() AS get_my_role)',
    'get_my_role()',
  )
}

const TABLES = ['dealer_vehicles', 'dealer_vehicle_images'] as const

describe('permisos: el mecanismo de catalog_vehicles, por rol y sin clave (P2)', () => {
  it('cada tabla tiene exactamente cuatro políticas, todas permisivas y TO authenticated', () => {
    for (const table of TABLES) {
      const policies = tablePolicies(table)
      expect(policies.map((p) => p.command).sort()).toEqual([
        'DELETE',
        'INSERT',
        'SELECT',
        'UPDATE',
      ])
      expect(policies.every((p) => p.permissive === 'PERMISSIVE')).toBe(true)
    }
  })

  it('leer: todo autenticado (USING true), y ninguna política dealer es TO public ni TO anon', () => {
    for (const table of TABLES) {
      const read = sqlPolicy(`${table}: leer`)
      expect(read.command).toBe('SELECT')
      expect(read.roles).toEqual(['authenticated'])
      expect(read.using).toBe('true')
      for (const op of ['insertar', 'editar', 'eliminar']) {
        expect(sqlPolicy(`${table}: ${op}`).roles).toEqual(['authenticated'])
      }
    }
    expect(dealerCatalogProbe().catalog.publicPolicies).toBe(0)
  })

  it.each(TABLES)(
    '%s: escribir pide el rol de China (admin u owner) Y que no esté bloqueado; ninguna clave de permiso',
    (table) => {
      for (const op of ['insertar', 'editar', 'eliminar']) {
        const p = sqlPolicy(`${table}: ${op}`)
        const text = unwrapRole(`${p.using ?? ''} ${p.withCheck ?? ''}`)
        expect(text).toContain(ROLE_PREDICATE)
        expect(text).toContain(NOT_BLOCKED)
        expect(text).toContain('is_blocked')
        expect(text).not.toContain('has_permission')
      }
      // El alta de una ficha lleva a su autor; las imágenes no tienen autor.
      const insert = sqlPolicy(`${table}: insertar`)
      expect(insert.withCheck?.includes('created_by = auth.uid()')).toBe(
        table === 'dealer_vehicles',
      )
    },
  )

  it('el predicado de rol es EL de China: la misma expresión que catalog_vehicles y catalog_vehicle_images', () => {
    for (const china of [
      'catalog_vehicles: admin/owner gestionar',
      'catalog_vehicle_images: admin/owner gestionar',
    ]) {
      const p = sqlPolicy(china)
      expect(unwrapRole(p.using)).toContain(ROLE_PREDICATE)
      expect(unwrapRole(p.withCheck)).toContain(ROLE_PREDICATE)
      // …y desde 20261105130000_catalogo_bloqueo.sql la de China también mira el bloqueo, con el mismo NOT COALESCE que
      // dealer (catalog-blocked.sql-parity.test.ts lo mide para China y Oficina).
      for (const text of [p.using, p.withCheck]) {
        expect(text).toContain(NOT_BLOCKED)
        expect(text).toContain('is_blocked')
      }
    }
  })

  it('el bucket dealer: público, 5 MB, sólo imágenes; sus tres políticas son TO authenticated y por rol, sin UPDATE', () => {
    const { bucket, storagePolicies } = dealerCatalogProbe().catalog
    expect(bucket).toEqual({
      public: true,
      fileSizeLimit: 5242880,
      allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
    })
    expect(Object.keys(storagePolicies).sort()).toEqual([
      'dealer_delete_writer',
      'dealer_insert_writer',
      'dealer_select_writer',
    ])
    for (const policy of Object.values(storagePolicies)) {
      expect(policy.roles).toEqual(['authenticated'])
      const text = `${policy.using ?? ''} ${policy.withCheck ?? ''}`
      expect(text).toContain("bucket_id = 'dealer'")
      expect(text).toContain(
        "(( SELECT get_my_role() AS get_my_role) = ANY (ARRAY['admin'::user_role, 'owner'::user_role]))",
      )
      expect(text).toContain('is_blocked')
      expect(text).not.toContain('has_permission')
    }
  })

  it('anon no tiene ningún privilegio de tabla ni EXECUTE de la RPC, y las dos tablas tienen RLS', () => {
    const { catalog } = dealerCatalogProbe()
    expect(Object.values(catalog.tableAnonPrivileges).some(Boolean)).toBe(false)
    expect(catalog.searchFnExecute).toEqual({
      authenticated: true,
      anon: false,
    })
    expect(catalog.rlsEnabled).toEqual({
      dealer_vehicles: true,
      dealer_vehicle_images: true,
    })
  })
})

describe('permisos: lo que mide la sonda con cada actor', () => {
  const probe = dealerCatalogProbe()
  const WRITERS = ['owner', 'admin']
  const NOT_WRITERS = ['advisor', 'advisorBlocked', 'adminBlocked']

  describe.each(TABLES)('%s', (table) => {
    it.each(WRITERS)('%s escribe (alta, edición y baja)', (actor) => {
      for (const op of ['insert', 'update', 'delete']) {
        const cell = probe.rls[`${actor}/${table}/${op}`]
        expect(cell, `${actor}/${table}/${op}`).toMatchObject({
          sqlstate: null,
          rows: 1,
        })
      }
    })

    it.each(NOT_WRITERS)(
      '%s no escribe: el alta da 42501 y la edición y la baja no tocan ninguna fila',
      (actor) => {
        expect(probe.rls[`${actor}/${table}/insert`]?.sqlstate).toBe('42501')
        for (const op of ['update', 'delete']) {
          expect(probe.rls[`${actor}/${table}/${op}`]).toMatchObject({
            sqlstate: null,
            rows: 0,
          })
        }
      },
    )

    it('leer lo hace cualquier autenticado, bloqueados incluidos (la lectura no mira el bloqueo)', () => {
      for (const actor of [...WRITERS, ...NOT_WRITERS]) {
        expect(probe.rls[`${actor}/${table}/select`]).toMatchObject({
          sqlstate: null,
          rows: 1,
        })
      }
    })

    it('anon no lee ni escribe: ni siquiera tiene el GRANT (42501)', () => {
      for (const op of ['select', 'insert', 'update', 'delete']) {
        expect(probe.rls[`anon/${table}/${op}`]?.sqlstate).toBe('42501')
      }
    })
  })

  it('un admin bloqueado no escribe aunque get_my_role() siga diciendo «admin»: lo frena el NOT is_blocked de la política', () => {
    expect(probe.rls['adminBlocked/dealer_vehicles/insert']?.sqlstate).toBe(
      '42501',
    )
    expect(probe.rls['adminBlocked/dealer_vehicles/update']?.rows).toBe(0)
    expect(probe.rls['adminBlocked/dealer_vehicle_images/delete']?.rows).toBe(0)
  })

  it('el asesor no puede dar de alta una ficha para otro ni borrar la suya, pero SÍ vincular una a su cotización', () => {
    expect(probe.cases['delete/asAdvisor']).toMatchObject({
      sqlstate: null,
      rows: 0,
    })
    expect(probe.cases['rpc/advisorLinks']).toMatchObject({
      sqlstate: null,
      rows: 1,
    })
    expect(probe.facts['rpc/advisorLinkedBoth']).toBe(true)
    expect(probe.facts['rpc/advisorUnlinkedBoth']).toBe(true)
    expect(probe.cases['rpc/advisorUnlinks']?.sqlstate).toBeNull()
  })

  it('el alta de una ficha para otro autor da 42501 aun siendo dueño', () => {
    expect(probe.cases['vehicle/insertForAnotherAuthor']?.sqlstate).toBe(
      '42501',
    )
  })

  describe('storage.objects del bucket dealer', () => {
    it.each(WRITERS)('%s sube, lee y borra de verdad', (actor) => {
      for (const op of ['select', 'insert', 'delete']) {
        expect(probe.storage[`${actor}/${op}`], `${actor}/${op}`).toMatchObject(
          { sqlstate: null, rows: 1 },
        )
      }
    })

    it.each([...NOT_WRITERS, 'anon'])(
      '%s no sube (42501), no ve ni borra nada por la API',
      (actor) => {
        expect(probe.storage[`${actor}/insert`]?.sqlstate).toBe('42501')
        expect(probe.storage[`${actor}/select`]).toMatchObject({ rows: 0 })
        expect(probe.storage[`${actor}/delete`]).toMatchObject({ rows: 0 })
      },
    )

    it('nadie puede modificar un objeto: los nombres son por hash y no se reescriben (no hay política de UPDATE)', () => {
      for (const actor of [...WRITERS, ...NOT_WRITERS, 'anon']) {
        expect(probe.storage[`${actor}/update`]?.rows).toBe(0)
      }
    })

    it('sin la política SELECT, remove() (un DELETE … RETURNING) no ve la fila y no borra nada, sin error', () => {
      expect(probe.facts['removeNeedsSelect']).toEqual({
        returningWithSelectPolicy: 1,
        returningWithoutSelectPolicy: 0,
        plainDeleteWithoutSelectPolicy: 0,
        objectStillThere: true,
      })
    })
  })
})

describe('la ficha', () => {
  const probe = dealerCatalogProbe()

  it('la fecha de los dos precios: cambiar cualquiera pone hoy, una fecha corregida a mano se respeta, sin ningún precio no hay fecha', () => {
    for (const fact of [
      'price/insertWithPriceIsToday',
      'price/insertWithUsedOnlyIsToday',
      'price/dateOnlyChangeKept',
      'price/newPriceSetsToday',
      'price/usedPriceSetsToday',
      'price/handCorrectedDateKept',
      'price/nullDateWithPriceSetsToday',
      'price/oneLeftKeepsDate',
      'price/noPriceNoDate',
    ]) {
      expect(probe.facts[fact], fact).toBe(true)
    }
  })

  it('los CHECK: cada precio > 0, tipo de los cuatro, título no vacío, enlace http(s)', () => {
    for (const c of [
      'price/zeroPrice',
      'price/negativePrice',
      'price/zeroUsedPrice',
      'price/negativeUsedPrice',
      'vehicle/badType',
      'vehicle/blankTitle',
      'vehicle/badUrl',
    ]) {
      expect(probe.cases[c]?.sqlstate, c).toBe('23514')
    }
    expect(probe.facts['vehicle/defaults']).toEqual({
      type: 'auto',
      active: true,
    })
  })

  it('los CHECK de precio son el espejo de invalidDealerPayload: cada precio NULL o > 0, y fecha si y sólo si hay al menos un precio', () => {
    expect(sqlCheckConstraint('dealer_vehicles_price_new_chk')).toEqual({
      table: 'dealer_vehicles',
      definition:
        'CHECK (dealer_price_new_usd IS NULL OR dealer_price_new_usd > 0::numeric)',
    })
    expect(sqlCheckConstraint('dealer_vehicles_price_used_chk')).toEqual({
      table: 'dealer_vehicles',
      definition:
        'CHECK (dealer_price_used_usd IS NULL OR dealer_price_used_usd > 0::numeric)',
    })
    expect(sqlCheckConstraint('dealer_vehicles_price_at_chk')).toEqual({
      table: 'dealer_vehicles',
      definition:
        'CHECK ((dealer_price_new_usd IS NULL AND dealer_price_used_usd IS NULL) = (dealer_price_at IS NULL))',
    })
  })

  it('el tope de 12 fotos: la 13.ª da 23514 y otra ficha sigue aceptando', () => {
    expect(probe.facts['cap/afterTwelve']).toBe(12)
    expect(probe.cases['cap/thirteenth']?.sqlstate).toBe('23514')
    expect(probe.cases['cap/otherFichaStillAccepts']?.sqlstate).toBeNull()
  })

  it('el tope de fotos del trigger es el de TypeScript', () => {
    const body = sqlFunction('dealer_vehicle_images_cap').src
    expect(body).toMatch(
      new RegExp(`\\)\\s*>=\\s*${DEALER_VEHICLE_MAX_IMAGES}\\s+THEN`),
    )
    expect(body).toContain("ERRCODE = '23514'")
    expect(DEALER_VEHICLE_MAX_IMAGES).toBe(12)
  })

  it('los tipos: el CHECK de la ficha, DEALER_VEHICLE_TYPES y VehicleType de USA son los mismos cuatro', () => {
    const everyVehicleType: Record<VehicleType, true> = {
      moto: true,
      auto: true,
      usa_chile: true,
      hybrid: true,
    }
    expect([...DEALER_VEHICLE_TYPES].sort()).toEqual(
      Object.keys(everyVehicleType).sort(),
    )
    const check = sqlCheckConstraint('dealer_vehicles_type_chk')
    expect(check.table).toBe('dealer_vehicles')
    const inCheck = [...check.definition.matchAll(/'([a-z_]+)'::text/g)].map(
      (m) => m[1],
    )
    expect(inCheck.sort()).toEqual([...DEALER_VEHICLE_TYPES].sort())
  })

  it('los triggers: la fecha del precio, updated_at y el tope de fotos', () => {
    expect(sqlTrigger('trg_dealer_vehicles_price_date')).toMatchObject({
      table: 'dealer_vehicles',
      timing: 'BEFORE',
      execFunction: 'dealer_vehicles_price_date',
    })
    expect(sqlTrigger('trg_dealer_vehicles_upd')).toMatchObject({
      table: 'dealer_vehicles',
      timing: 'BEFORE',
      events: ['UPDATE'],
      execFunction: 'set_updated_at',
    })
    expect(sqlTrigger('trg_dealer_vehicle_images_cap')).toMatchObject({
      table: 'dealer_vehicle_images',
      timing: 'BEFORE',
      events: ['INSERT'],
      execFunction: 'dealer_vehicle_images_cap',
    })
  })

  it('una ficha no se borra mientras una cotización la nombre (23503); sin cotizaciones se borra y las fotos caen', () => {
    expect(probe.cases['delete/withQuotes']?.sqlstate).toBe('23503')
    expect(probe.cases['delete/withQuotes']?.message).toContain(
      'quotes_dealer_vehicle_fkey',
    )
    expect(probe.cases['delete/withoutQuotes']).toMatchObject({
      sqlstate: null,
      rows: 1,
    })
    expect(probe.facts['delete/imagesFellWithIt']).toBe(true)
    // Borrada la cotización (la pareja entera), la ficha queda libre.
    expect(probe.cases['delete/quoteDeletedByItsAuthor']?.sqlstate).toBeNull()
    expect(probe.cases['delete/thenTheFichaDeletes']).toMatchObject({
      sqlstate: null,
      rows: 1,
    })
  })
})

describe('la pareja con ficha', () => {
  const probe = dealerCatalogProbe()

  it('las dos de la pareja con la misma ficha pasan; con fichas distintas, o con una sola, caen (23514)', () => {
    expect(probe.cases['pair/sameFicha']).toMatchObject({
      sqlstate: null,
      rows: 2,
    })
    expect(probe.facts['pair/sameFichaLinkedBoth']).toBe(true)
    expect(probe.cases['pair/differentFichas']?.sqlstate).toBe('23514')
    expect(probe.cases['pair/onlyOneLinked']?.sqlstate).toBe('23514')
  })

  it('sólo una dealer lleva ficha (CHECK 23514), y la ficha tiene que existir (FK 23503)', () => {
    expect(probe.cases['pair/fichaOnNonDealer']?.sqlstate).toBe('23514')
    expect(probe.cases['pair/fichaOnNonDealer']?.message).toContain(
      'quotes_dealer_vehicle_chk',
    )
    expect(probe.cases['pair/missingFicha']?.sqlstate).toBe('23503')
    expect(probe.cases['rpc/missingFicha']?.sqlstate).toBe('23503')
  })

  it('una dealer suelta también puede llevar ficha', () => {
    expect(probe.cases['pair/looseDealerWithFicha']?.sqlstate).toBeNull()
  })

  it('update_dealer_quote_pair: con la columna nueva pasa, sin ella da 22023, y otro asesor recibe 42501 (un admin sí edita)', () => {
    expect(probe.cases['rpc/withoutTheColumn']?.sqlstate).toBe('22023')
    expect(probe.cases['rpc/otherAdvisor']?.sqlstate).toBe('42501')
    expect(probe.cases['rpc/adminLinksAnotherAuthors']).toMatchObject({
      sqlstate: null,
    })
  })

  it('las dos funciones de la pareja conservan su cuerpo vigente: lo único que cambia es la columna nueva', () => {
    const strip = (sql: string, fn: string): string[] => {
      const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`)
      expect(start, `${fn} no está`).toBeGreaterThanOrEqual(0)
      const end = sql.indexOf('\n$$;', start)
      return sql
        .slice(start, end)
        .split('\n')
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter((l) => l !== '' && !l.startsWith('--'))
    }
    const before = readMigration(PAIR_FILE)
    const after = readMigration(FILE)
    for (const fn of ['quotes_check_dealer_pair', 'update_dealer_quote_pair']) {
      const was = strip(before, fn)
      const now = strip(after, fn)
      const added = now.filter((l) => !was.includes(l))
      const removed = was.filter((l) => !now.includes(l))
      // La lista de columnas cambia de línea ('dealer_destination' gana la hermana); nada más cambia.
      expect(added.sort()).toEqual(
        fn === 'quotes_check_dealer_pair'
          ? [
              "'computed_policy', 'constants_snapshot', 'dealer_destination', 'dealer_vehicle_id',",
            ]
          : [
              "'computed_policy', 'constants_snapshot', 'dealer_destination', 'dealer_vehicle_id',",
              'dealer_vehicle_id = r.dealer_vehicle_id,',
            ],
      )
      expect(removed).toEqual([
        "'computed_policy', 'constants_snapshot', 'dealer_destination',",
      ])
      expect(now.length - was.length).toBe(added.length - removed.length)
    }
  })
})

describe('la RPC search_dealer_vehicles', () => {
  const probe = dealerCatalogProbe()
  const fn = sqlFunction('search_dealer_vehicles')

  it('es INVOKER (manda la RLS de quien llama), con search_path fijo, plan a medida siempre y dieciocho argumentos (p_type y los doce de los filtros de ficha, opcionales y al final)', () => {
    expect(fn.securityDefiner).toBe(false)
    // force_custom_plan: con un plan genérico un término raro o ausente recorre todas las fichas (medido, DECISIONES.md 2026-11-04).
    expect(fn.config).toEqual([
      'search_path=public',
      'plan_cache_mode=force_custom_plan',
    ])
    expect(fn.args).toBe(
      'p_q text, p_status text, p_after_created_at timestamp with time zone, p_after_id uuid, p_limit integer, p_type text, ' +
        'p_brands text[], p_models text[], p_year_min integer, p_year_max integer, p_mileage_min integer, p_mileage_max integer, ' +
        'p_price_min numeric, p_price_max numeric, p_price_condition text, p_dealers text[], p_locations text[], p_colors text[]',
    )
  })

  it('el tope de página de SQL es el de TypeScript, y la página de la pantalla cabe con su fila de más', () => {
    expect(fn.src).toContain(
      `least(coalesce(p_limit, 12), ${DEALER_VEHICLES_MAX_PAGE})`,
    )
    expect(DEALER_VEHICLES_MAX_PAGE).toBe(50)
    expect(DEALER_VEHICLES_PAGE_SIZE + 1).toBeLessThanOrEqual(
      DEALER_VEHICLES_MAX_PAGE,
    )
    expect(probe.cases['search/hugeLimitIsCapped']?.rows).toBe(
      DEALER_VEHICLES_MAX_PAGE,
    )
    expect(probe.cases['search/zeroLimitIsOne']?.rows).toBe(1)
    expect(probe.cases['search/nullLimitIsTwelve']?.rows).toBe(12)
  })

  it('cada rama implica el predicado de su índice parcial y el cursor es una comparación de fila con centinelas', () => {
    // Dos ramas estáticas, no `is_active OR (…)`: sólo así el planificador usa el índice parcial.
    expect(fn.src).toMatch(/v_act AND d\.is_active/)
    expect(fn.src).toMatch(/v_arc AND NOT d\.is_active/)
    expect(fn.src).toContain('(d.created_at, d.id) < (v_at, v_id)')
    expect(fn.src).toContain("'infinity'::timestamptz")
    expect(fn.src).toContain("'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid")
    // Nada de `p_after IS NULL OR …` (le quita el índice a un plan genérico).
    expect(fn.src).not.toMatch(/p_after_\w+ IS NULL/)
    expect(fn.src).toContain("d.search_text LIKE '%' || v_q || '%' ESCAPE '\\'")
    expect(fn.src).toContain('char_length(v_raw) >= 3')
  })

  it('el cursor no repite ni salta: se pagina entera (de a 50 y de a 12), sin empates rotos y con la ficha más vieja (más allá de la 1000)', () => {
    for (const key of ['cursor/all50', 'cursor/all12']) {
      const page = probe.facts[key] as Record<string, unknown>
      expect(page['rows'], key).toBe(page['distinct'])
      expect(page['strictlyOrdered'], key).toBe(true)
      expect(page['includesLast'], key).toBe(true)
      expect(page['rows'] as number, key).toBeGreaterThan(1000)
    }
    const all = probe.facts['cursor/all50'] as Record<string, unknown>
    expect(all['rows']).toBe(all['equalsRowCount'])
    expect(probe.facts['cursor/all12']).toMatchObject({
      rows: all['rows'],
    })
    // Páginas: ceil(filas / página) + la que viene vacía y corta el bucle.
    expect(all['pages']).toBe(Math.ceil((all['rows'] as number) / 50) + 1)
  })

  it('archivadas y «todas» también se paginan enteras; «todas» suma las dos', () => {
    const archived = probe.facts['cursor/archived'] as Record<string, unknown>
    expect(archived).toMatchObject({
      rows: 5,
      distinct: 5,
      strictlyOrdered: true,
      includesLast: true,
    })
    const everything = probe.facts['cursor/everything'] as Record<
      string,
      unknown
    >
    expect(everything['rows']).toBe(everything['equalsRowCount'])
    expect(everything['distinct']).toBe(everything['rows'])
    expect(everything['rows'] as number).toBe(
      (probe.facts['cursor/all50'] as { rows: number }).rows + 5,
    )
    expect(probe.cases['search/archivedOnly']?.rows).toBe(5)
  })

  it('la búsqueda también pagina por cursor, sin repetir ni saltar', () => {
    const page = probe.facts['cursor/searchSondavin'] as Record<string, unknown>
    expect(page).toMatchObject({
      rows: 1000,
      distinct: 1000,
      strictlyOrdered: true,
      includesLast: true,
    })
    expect(page['rows']).toBe(page['equalsActiveSondaRows'])
  })

  it('la búsqueda: piso de 3 letras, VIN parcial, sin acentos ni mayúsculas, por dealer; % y _ son literales', () => {
    const rows = (c: string): unknown => probe.cases[c]?.rows
    expect(rows('search/twoLetters')).toBe(0)
    expect(rows('search/blankIsTheList')).toBe(12)
    expect(rows('search/vinExact')).toBe(1)
    expect(rows('search/vinPartial')).toBe(1)
    expect(rows('search/accentFolds')).toBe(1)
    expect(rows('search/accentedTermFolds')).toBe(1)
    expect(rows('search/dealerNameFolds')).toBe(1)
    expect(rows('search/percentIsLiteral')).toBe(0)
    expect(rows('search/underscoreIsLiteral')).toBe(0)
    expect(rows('search/absentTerm')).toBe(0)
  })

  it('«archivadas» es un filtro de pantalla: una archivada no sale en «activas» y sale al pedirla; un status inválido da 22023', () => {
    expect(probe.cases['search/archivedHiddenFromActiveSearch']?.rows).toBe(0)
    expect(probe.cases['search/archivedFoundWhenAsked']?.rows).toBe(1)
    expect(probe.cases['search/invalidStatus']?.sqlstate).toBe('22023')
  })

  it('la portada es la foto de menor sort_order, o nada si no hay fotos; anon no ejecuta la RPC', () => {
    expect(probe.facts['search/coverIsTheLowestSortOrder']).toBe(true)
    expect(probe.facts['search/coverIsNullWithoutPhotos']).toBe(true)
    expect(probe.facts['search/returnsBothPrices']).toBe(true)
    expect(probe.cases['search/asAnon']?.sqlstate).toBe('42501')
    // Un bloqueado también lee la lista: la RPC es de sólo lectura.
    expect(probe.facts['cursor/asAdminBlockedReadsToo']).toBe(
      (probe.facts['cursor/all50'] as { rows: number }).rows,
    )
  })

  it('p_type filtra en el servidor: cada tipo se pagina entero (sin repetir ni saltar) y trae sólo su tipo; con estado y con búsqueda se suma', () => {
    const page = (key: string): Record<string, unknown> =>
      probe.facts[key] as Record<string, unknown>
    // Conteos conocidos de la siembra de la sonda (moto 15 activas + 5 archivadas, hybrid 10, usa_chile 3): no se leen de la propia consulta.
    const expected: Record<string, { rows: number; type: string }> = {
      'type/moto': { rows: 15, type: 'moto' },
      'type/hybrid': { rows: 10, type: 'hybrid' },
      'type/usaChile': { rows: 3, type: 'usa_chile' },
      'type/motoArchived': { rows: 5, type: 'moto' },
      'type/motoAll': { rows: 20, type: 'moto' },
      'type/motoWithSearch': { rows: 5, type: 'moto' },
    }
    for (const [key, want] of Object.entries(expected)) {
      expect(page(key)['error'], key).toBeUndefined()
      expect(page(key), key).toMatchObject({
        rows: want.rows,
        distinct: want.rows,
        strictlyOrdered: true,
        includesLast: true,
        types: [want.type],
      })
      expect(page(key)['equalsRowCount'], key).toBe(want.rows)
    }
    // 'auto' es el resto (más de una página de 50: el cursor lo recorre).
    expect(page('type/auto')['error']).toBeUndefined()
    expect(page('type/auto')['rows']).toBe(page('type/auto')['equalsRowCount'])
    expect(page('type/auto')['rows'] as number).toBeGreaterThan(900)
    expect(page('type/auto')['types']).toEqual(['auto'])
    // Paginado de a 4 (moto, 15 activas): ceil(15 / 4) + la página vacía que corta el bucle.
    expect(page('type/moto')['pages']).toBe(Math.ceil(15 / 4) + 1)
  })

  it('con p_type NULL (o en blanco) el resultado es el de siempre; un tipo fuera de los cuatro da 22023; los llamadores de cinco argumentos siguen andando', () => {
    const all = probe.facts['cursor/all50'] as Record<string, unknown>
    for (const key of ['type/nullSameAsAll', 'type/blankSameAsAll']) {
      const page = probe.facts[key] as Record<string, unknown>
      expect(page['error'], key).toBeUndefined()
      expect(page, key).toMatchObject({
        rows: all['rows'],
        distinct: all['distinct'],
        pages: all['pages'],
        strictlyOrdered: true,
        includesLast: true,
      })
      expect(page['rows'], key).toBe(page['equalsRowCount'])
    }
    expect(probe.cases['search/typeInvalid']?.sqlstate).toBe('22023')
    expect(probe.cases['search/typeUppercaseIsInvalid']?.sqlstate).toBe('22023')
    expect(probe.cases['search/omittedTypeStillWorks']?.rows).toBe(12)
    // Por nombre (como lo manda PostgREST), sin el cursor ni el término.
    expect(probe.cases['search/typeByName']?.rows).toBe(3)
  })

  it('una sola función con ese nombre (las de cinco y seis argumentos se soltaron), sin EXECUTE para PUBLIC ni anon, y anon no la ejecuta ni con tipo', () => {
    const { catalog } = dealerCatalogProbe()
    expect(catalog.searchFnOverloads).toBe(1)
    expect(catalog.searchFnFiveArgsExists).toBe(false)
    expect(catalog.searchFnSixArgsExists).toBe(false)
    expect(catalog.searchFnPublicExecute).toBe(false)
    expect(catalog.searchFnExecute).toEqual({
      authenticated: true,
      anon: false,
    })
    expect(probe.cases['search/typeAsAnon']?.sqlstate).toBe('42501')
  })

  it('un bloqueado sigue leyendo el catálogo, también filtrado por tipo (a propósito: bloqueo-api, «Lo que quedó fuera»)', () => {
    expect(probe.facts['type/asAdminBlockedReadsToo']).toBe(15)
  })

  it('el filtro de tipo en cada rama: (v_type IS NULL OR …) sólo es seguro con plan a medida, y la rama sigue implicando su índice parcial', () => {
    expect(fn.src).toContain('(v_type IS NULL OR d.vehicle_type = v_type)')
    // El OR de un parámetro opcional sólo se pliega (y deja el plan de hoy) con force_custom_plan: se mide con un NULL.
    expect(fn.config).toContain('plan_cache_mode=force_custom_plan')
    expect(fn.src).toMatch(/v_act AND d\.is_active\s+AND \(v_type IS NULL/)
    expect(fn.src).toMatch(/v_arc AND NOT d\.is_active\s+AND \(v_type IS NULL/)
    expect(fn.src).toContain("'moto', 'auto', 'usa_chile', 'hybrid'")
  })

  it('los índices que sostienen cada consulta existen con la forma esperada (parciales, en el sentido del ORDER BY)', () => {
    const { indexes } = dealerCatalogProbe().catalog
    expect(indexes['idx_dealer_vehicles_active_order']).toContain(
      '(created_at DESC, id DESC) WHERE is_active',
    )
    expect(indexes['idx_dealer_vehicles_archived_order']).toContain(
      '(created_at DESC, id DESC) WHERE (NOT is_active)',
    )
    expect(indexes['idx_dealer_vehicles_search_active']).toContain(
      'USING gin (search_text gin_trgm_ops) WHERE is_active',
    )
    expect(indexes['idx_dealer_vehicles_search_archived']).toContain(
      'USING gin (search_text gin_trgm_ops) WHERE (NOT is_active)',
    )
    expect(indexes['idx_dealer_vehicle_images_vehicle']).toContain(
      '(dealer_vehicle_id, sort_order)',
    )
    // El refcount cuenta por la expresión: un índice de expresión sirve sólo si el WHERE la repite carácter por carácter.
    expect(indexes['idx_dealer_vehicle_images_path']).toContain(
      "(storage_path_from_public_url('dealer'::text, url))",
    )
    expect(indexes['quotes_dealer_vehicle_idx']).toContain(
      '(dealer_vehicle_id, created_at DESC, dealer_pair_id DESC NULLS LAST, dealer_container, id DESC) WHERE (dealer_vehicle_id IS NOT NULL)',
    )
  })

  it('los índices de los filtros de ficha: el valor y el orden de la lista para los de texto, el valor para año y millas, la expresión en double precision (no parcial) para el precio', () => {
    const { indexes } = dealerCatalogProbe().catalog
    expect(DEALER_FILTER_INDEXES).toHaveLength(16)
    for (const col of [
      'brand',
      'model',
      'dealer_name',
      'dealer_location',
      'color',
    ]) {
      expect(indexes[`idx_dealer_vehicles_${col}_active_order`], col).toContain(
        `(${col}, created_at DESC, id DESC) WHERE is_active`,
      )
      expect(
        indexes[`idx_dealer_vehicles_${col}_archived_order`],
        col,
      ).toContain(`(${col}, created_at DESC, id DESC) WHERE (NOT is_active)`)
    }
    for (const [name, col] of [
      ['year', 'year'],
      ['mileage', 'mileage_mi'],
    ] as const) {
      expect(indexes[`idx_dealer_vehicles_${name}_active`]).toContain(
        `(${col}) WHERE is_active`,
      )
      expect(indexes[`idx_dealer_vehicles_${name}_archived`]).toContain(
        `(${col}) WHERE (NOT is_active)`,
      )
    }
    // Con RLS, el planificador usa las estadísticas de una columna sólo con un operador leakproof (numeric_ge no lo es, float8ge
    // sí), y nunca las de la expresión de un índice PARCIAL: por eso el precio va en double precision y sin WHERE.
    expect(indexes['idx_dealer_vehicles_price_new']).toMatch(
      /\(\(\(dealer_price_new_usd\)::double precision\)\)$/,
    )
    expect(indexes['idx_dealer_vehicles_price_used']).toMatch(
      /\(\(\(dealer_price_used_usd\)::double precision\)\)$/,
    )
  })
})

/**
 * Lo que se sembró en la sonda con una fórmula (dealer-catalog-probe.ts, las 1005 fichas): los conteos esperados de los filtros
 * salen de acá, no de la propia consulta ni del conteo de la tabla.
 */
const SEEDED = Array.from({ length: 1005 }, (_, k) => {
  const i = k + 1
  return {
    active: i % 200 !== 0,
    brand: ['Toyota', 'Honda', 'Mazda', 'Ford'][i % 4]!,
    model: `Modelo ${i % 17}`,
    dealer: `Dealer ${i % 9}`,
    year: 2000 + (i % 20),
    mileage: i % 7 === 0 ? null : (i * 37) % 200000,
    color:
      i % 11 === 0 ? null : ['Sonda rojo', 'Sonda azul', 'Sonda gris'][i % 3]!,
    location: ['Sonda Miami, FL', 'Sonda Houston, TX', 'Sonda Orlando, FL'][
      Math.floor(i / 3) % 3
    ]!,
  }
})
const activeSeeded = SEEDED.filter((r) => r.active)

describe('los filtros de ficha de search_dealer_vehicles (20261105138000, docs/catalogo-dealer.md D6)', () => {
  const probe = dealerCatalogProbe()
  const fn = sqlFunction('search_dealer_vehicles')
  const page = (key: string): Record<string, unknown> =>
    probe.facts[`filters/${key}`] as Record<string, unknown>

  it('cada filtro se resuelve en el servidor y se pagina ENTERO por cursor: sin repetir ni saltar, y trae lo mismo que la tabla', () => {
    expect(DEALER_FILTER_PAGINATIONS.length).toBeGreaterThan(30)
    for (const { key } of DEALER_FILTER_PAGINATIONS) {
      const p = page(key)
      expect(p['error'], key).toBeUndefined()
      expect(p['rows'], key).toBe(p['equalsRowCount'])
      expect(p['distinct'], key).toBe(p['rows'])
      expect(p['strictlyOrdered'], key).toBe(true)
    }
    // Sólo uno vuelve vacío a propósito: un color que sólo tiene una archivada, pedido en «activas».
    expect(
      DEALER_FILTER_PAGINATIONS.filter((c) => page(c.key)['rows'] === 0).map(
        (c) => c.key,
      ),
    ).toEqual(['colorArchivedOnlyInActive'])
  })

  it('los conteos conocidos de la siembra (no se leen de la propia consulta)', () => {
    const rows = (key: string): unknown => page(key)['rows']
    const n = (pred: (r: (typeof SEEDED)[number]) => boolean): number =>
      activeSeeded.filter(pred).length
    // Las raras: dos activas y una archivada, sembradas a mano.
    expect(rows('brandRare')).toBe(2)
    expect(rows('brandRareAll')).toBe(3)
    expect(rows('brandRareArchived')).toBe(1)
    for (const key of [
      'modelRare',
      'yearRare',
      'mileageRare',
      'dealerRare',
      'locationRare',
      'colorRare',
    ]) {
      expect(rows(key), key).toBe(2)
    }
    expect(rows('colorArchivedOnly')).toBe(1)
    // Las de la fórmula (la «Mazda Tributé» suelta de la búsqueda suma una Mazda).
    expect(rows('brandOne')).toBe(n((r) => r.brand === 'Mazda') + 1)
    expect(rows('model')).toBe(n((r) => r.model === 'Modelo 3'))
    expect(rows('modelMany')).toBe(
      n((r) => r.model === 'Modelo 3' || r.model === 'Modelo 5'),
    )
    expect(rows('yearRange')).toBe(n((r) => r.year >= 2005 && r.year <= 2009))
    expect(rows('yearMin')).toBe(n((r) => r.year >= 2015))
    // ≤ 2002 también trae las dos raras activas (de 1987 y 1988).
    expect(rows('yearMax')).toBe(n((r) => r.year <= 2002) + 2)
    expect(rows('mileageRange')).toBe(
      n((r) => r.mileage != null && r.mileage >= 10000 && r.mileage <= 20000),
    )
    expect(rows('mileageMax')).toBe(
      n((r) => r.mileage != null && r.mileage <= 1000),
    )
    expect(rows('dealer')).toBe(n((r) => r.dealer === 'Dealer 3'))
    expect(rows('dealerMany')).toBe(
      n((r) => r.dealer === 'Dealer 3' || r.dealer === 'Dealer 5'),
    )
    expect(rows('location')).toBe(n((r) => r.location === 'Sonda Houston, TX'))
    expect(rows('locationMany')).toBe(
      n(
        (r) =>
          r.location === 'Sonda Houston, TX' ||
          r.location === 'Sonda Orlando, FL',
      ),
    )
    expect(rows('color')).toBe(n((r) => r.color === 'Sonda rojo'))
    expect(rows('colorMany')).toBe(
      n((r) => r.color === 'Sonda rojo' || r.color === 'Sonda azul'),
    )
    expect(rows('combo')).toBe(
      n(
        (r) =>
          r.brand === 'Mazda' &&
          r.year >= 2005 &&
          r.year <= 2014 &&
          r.color === 'Sonda gris',
      ),
    )
    // Cada conteo de verdad filtra: ninguno es «la lista entera».
    for (const key of ['model', 'yearRange', 'dealer', 'location', 'color']) {
      expect(rows(key) as number, key).toBeLessThan(activeSeeded.length / 2)
      expect(rows(key) as number, key).toBeGreaterThan(0)
    }
  })

  it('se suman entre sí, con el tipo, con el estado y con la búsqueda', () => {
    expect(page('combo')['pages']).toBe(
      Math.ceil((page('combo')['rows'] as number) / 7) + 1,
    )
    expect(page('comboType')['titles']).toEqual(
      [100, 300, 500, 700, 900].map((i) => `Sonda Toyota ${i}`),
    )
    expect(page('comboSearch')['rows'] as number).toBeGreaterThan(0)
    expect(page('brandRareArchived')['titles']).toEqual(['Sonda rara 3'])
  })

  it('con todo NULL (o los arrays vacíos) es la lista de siempre; por nombre, como PostgREST, y con seis argumentos sigue andando', () => {
    for (const key of ['nullSameAsAll', 'emptyArraysSameAsAll']) {
      expect(page(key)['rows'], key).toBe(page(key)['equalsRowCount'])
      expect(page(key)['rows'] as number, key).toBeGreaterThan(1000)
    }
    expect(probe.cases['filters/sixArgsStillWork']?.rows).toBe(12)
    expect(probe.cases['filters/emptyArrayIsNone']?.rows).toBe(12)
    expect(probe.cases['filters/conditionBlankIsNone']?.rows).toBe(12)
    expect(probe.cases['filters/equalMinMaxIsValid']?.sqlstate).toBeNull()
  })

  it('nada se trunca: un filtro que trae las 1005 pagina más allá de la 1000, y la ficha más vieja de todas aparece por su marca', () => {
    expect(page('yearAllBeyond1000')).toMatchObject({
      rows: 1005,
      distinct: 1005,
      includesLast: true,
      strictlyOrdered: true,
    })
    expect(page('brandOldest')).toMatchObject({
      rows: 1,
      includesLast: true,
      titles: ['Sonda Lada vieja'],
    })
  })

  it('el precio: lo que devuelve la RPC es lo que dice dealerPriceMatches, caso por caso (bordes, decimales, nuevo, usado, cualquiera)', () => {
    expect(DEALER_PRICE_PROBE_CASES.length).toBeGreaterThan(10)
    for (const c of DEALER_PRICE_PROBE_CASES) {
      const got = probe.facts[`price/${c.key}`] as Record<string, unknown>
      expect(got['error'], c.key).toBeUndefined()
      const want = DEALER_PRICE_PROBE_ROWS.filter((r) =>
        dealerPriceMatches(r, {
          min: c.min,
          max: c.max,
          condition: c.condition,
        }),
      )
        .map((r) => r.title)
        .sort()
      expect(got['titles'], c.key).toEqual(want)
    }
    // Y la elección no es trivial: sin condición mira los dos, con condición sólo uno.
    const titles = (k: string): unknown =>
      (probe.facts[`price/${k}`] as Record<string, unknown>)['titles']
    expect(titles('range')).not.toEqual(titles('rangeNew'))
    expect(titles('range')).toEqual(titles('rangeUsed'))
  })

  it('las guardas: un rango invertido, millas o precio negativos, una condición fuera de new | used o un valor vacío en un array dan 22023', () => {
    for (const key of [
      'invertedYear',
      'invertedMileage',
      'invertedPrice',
      'negativeMileage',
      'negativePrice',
      'conditionInvalid',
      'conditionUppercase',
      'blankElement',
      'emptyElement',
      'nullElement',
    ]) {
      expect(probe.cases[`filters/${key}`]?.sqlstate, key).toBe('22023')
    }
  })

  it('anon no la ejecuta con filtros; un bloqueado sigue leyendo, también filtrado', () => {
    expect(probe.cases['filters/asAnon']?.sqlstate).toBe('42501')
    expect(probe.facts['filters/asAdminBlockedReadsToo']).toBe(2)
  })

  it('cada filtro va en las CUATRO consultas (lista y búsqueda, activas y archivadas), justo después del tipo', () => {
    const count = (needle: string): number => fn.src.split(needle).length - 1
    for (const [one, many, col] of [
      ['v_brand', 'v_brands', 'brand'],
      ['v_model', 'v_models', 'model'],
      ['v_dealer', 'v_dealers', 'dealer_name'],
      ['v_location', 'v_locations', 'dealer_location'],
      ['v_color', 'v_colors', 'color'],
    ] as const) {
      expect(count(`(${one} IS NULL OR d.${col} = ${one})`), col).toBe(4)
      expect(count(`(${many} IS NULL OR d.${col} = ANY (${many}))`), col).toBe(
        4,
      )
    }
    for (const needle of [
      '(p_year_min IS NULL OR d.year >= p_year_min)',
      '(p_year_max IS NULL OR d.year <= p_year_max)',
      '(p_mileage_min IS NULL OR d.mileage_mi >= p_mileage_min)',
      '(p_mileage_max IS NULL OR d.mileage_mi <= p_mileage_max)',
      "(v_pcond = 'new' AND d.dealer_price_new_usd IS NOT NULL)",
      "(v_pcond = 'used' AND d.dealer_price_used_usd IS NOT NULL)",
      "v_pcond IS DISTINCT FROM 'used' AND d.dealer_price_new_usd::double precision >= coalesce(v_pmin, 0)",
      "v_pcond IS DISTINCT FROM 'new' AND d.dealer_price_used_usd::double precision >= coalesce(v_pmin, 0)",
    ]) {
      expect(count(needle), needle).toBe(4)
    }
    // Las dos ramas siguen implicando su índice parcial, con el tipo primero y los filtros después.
    expect(fn.src).toMatch(
      /v_act AND d\.is_active\s+AND \(v_type IS NULL OR d\.vehicle_type = v_type\)\s+AND \(v_brand IS NULL/,
    )
    expect(fn.src).toMatch(
      /v_arc AND NOT d\.is_active\s+AND \(v_type IS NULL OR d\.vehicle_type = v_type\)\s+AND \(v_brand IS NULL/,
    )
  })

  it('un valor va por igualdad y varios por = ANY (un = ANY de un elemento no usa el orden del índice), y el precio en double precision', () => {
    for (const [one, many, p] of [
      ['v_brand', 'v_brands', 'p_brands'],
      ['v_model', 'v_models', 'p_models'],
      ['v_dealer', 'v_dealers', 'p_dealers'],
      ['v_location', 'v_locations', 'p_locations'],
      ['v_color', 'v_colors', 'p_colors'],
    ] as const) {
      expect(fn.src).toMatch(
        new RegExp(
          `${one}\\s+constant text\\s+:= CASE WHEN cardinality\\(${p}\\) = 1 THEN ${p}\\[1\\] END;`,
        ),
      )
      expect(fn.src).toMatch(
        new RegExp(
          `${many}\\s+constant text\\[\\] := CASE WHEN cardinality\\(${p}\\) > 1 THEN ${p} END;`,
        ),
      )
    }
    expect(fn.src).toMatch(/v_pmin\s+constant double precision := p_price_min;/)
    expect(fn.src).toMatch(/v_pmax\s+constant double precision := p_price_max;/)
    // Nada compara el precio como numeric (con RLS el planificador estimaría a ciegas).
    expect(fn.src).not.toMatch(/d\.dealer_price_(new|used)_usd\s*[<>]=/)
    expect(fn.src).toContain("'new', 'used'")
  })
})

describe('dealer_filter_facets (las opciones de los filtros de texto)', () => {
  const probe = dealerCatalogProbe()
  const fn = sqlFunction('dealer_filter_facets')

  it('es INVOKER, con search_path fijo, sin argumentos; sólo authenticated la ejecuta (ni PUBLIC ni anon)', () => {
    expect(fn.securityDefiner).toBe(false)
    expect(fn.config).toEqual(['search_path=public'])
    expect(fn.args).toBe('')
    expect(probe.catalog.facetsExecute).toEqual({
      authenticated: true,
      anon: false,
      public: false,
    })
    expect(probe.cases['facets/asAnon']?.sqlstate).toBe('42501')
    expect(probe.facts['facets/asAdminBlocked']).toBe(true)
  })

  it('trae los DISTINCT de cada columna de TODAS las fichas: la más vieja, una que sólo tiene una archivada y una ubicación con coma; sin NULL', () => {
    const f = probe.facts['facets/asAdvisor'] as Record<string, unknown>
    expect(f['error']).toBeUndefined()
    expect(f).toMatchObject({
      brandsAreTheDistinct: true,
      modelsAreTheDistinct: true,
      dealersAreTheDistinct: true,
      locationsAreTheDistinct: true,
      colorsAreTheDistinct: true,
      noNulls: true,
      hasOldestBrand: true,
      hasOldestColor: true,
      hasRareBrand: true,
      hasArchivedOnlyColor: true,
      hasLocationWithComma: true,
    })
  })

  it('recorre cada columna por saltos sobre sus dos índices (activas y archivadas), no fila por fila', () => {
    expect(fn.src).toMatch(/WITH RECURSIVE/)
    for (const [cte, col] of [
      ['brand', 'brand'],
      ['model', 'model'],
      ['dealer', 'dealer_name'],
      ['location', 'dealer_location'],
      ['color', 'color'],
    ] as const) {
      expect(fn.src, col).toContain(
        `SELECT (SELECT ${col} FROM public.dealer_vehicles WHERE is_active AND ${col} > p.v ORDER BY ${col} LIMIT 1) FROM ${cte}_a p`,
      )
      expect(fn.src, col).toContain(
        `SELECT (SELECT ${col} FROM public.dealer_vehicles WHERE NOT is_active AND ${col} > p.v ORDER BY ${col} LIMIT 1) FROM ${cte}_z p`,
      )
    }
    expect(fn.src).not.toMatch(/\bDISTINCT\b/i)
  })
})

describe('storage_object_refcount cuenta el bucket dealer', () => {
  const probe = dealerCatalogProbe()

  it('cuenta las fotos que referencian el objeto (dos fichas pueden compartir uno), no cuenta otro bucket, y sigue rechazando uno fuera del mapa', () => {
    expect(probe.facts['refcount/oneImage']).toBe(1)
    expect(probe.facts['refcount/sharedByTwo']).toBe(2)
    expect(probe.facts['refcount/unknownPath']).toBe(0)
    expect(probe.facts['refcount/otherBucketUrl']).toBe(0)
    expect(probe.cases['refcount/unknownBucket']?.sqlstate).toBe('P0001')
    expect(probe.cases['refcount/emptyPath']?.sqlstate).toBe('P0001')
  })

  it('lo ejecuta un autenticado (los cleanupOrphan*) y no anon', () => {
    expect(probe.cases['refcount/asAdvisor']?.sqlstate).toBeNull()
    expect(probe.cases['refcount/asAnon']?.sqlstate).toBe('42501')
  })

  it('la rama usa la misma expresión que el índice (storage_path_from_public_url)', () => {
    const body = sqlFunction('storage_object_refcount').src
    expect(body).toMatch(
      /when 'dealer' then\s+select count\(\*\) into v_n from public\.dealer_vehicle_images\s+where public\.storage_path_from_public_url\('dealer', url\) = p_path;/,
    )
  })
})

describe('la migración cierra anon (la red estática lee este texto)', () => {
  const sql = readMigration(FILE)

  it('un REVOKE ALL … FROM anon por tabla, y FROM PUBLIC y anon por cada función, con su firma completa', () => {
    for (const table of TABLES) {
      expect(sql).toContain(`REVOKE ALL ON TABLE public.${table}`)
    }
    expect(sql).toMatch(
      /REVOKE ALL ON TABLE public\.dealer_vehicles\s+FROM anon;/,
    )
    expect(sql).toMatch(
      /REVOKE ALL ON TABLE public\.dealer_vehicle_images FROM anon;/,
    )
    for (const sig of [
      'public.dealer_vehicles_price_date()',
      'public.dealer_vehicle_images_cap()',
      'public.storage_object_refcount(p_bucket text, p_path text)',
      'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer)',
      'public.update_dealer_quote_pair(uuid, timestamptz, jsonb, jsonb)',
      'public.quotes_check_dealer_pair()',
    ]) {
      expect(sql, sig).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
      expect(sql, sig).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM anon;`)
    }
    // El trigger del chequeo diferido sigue sin EXECUTE para authenticated (20261104130000): se repite.
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.quotes_check_dealer_pair() FROM authenticated;',
    )
  })

  it('la RPC de la lista se concede sólo a authenticated, y no hay clave de permiso: ni INSERT en permissions ni has_permission', () => {
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.search_dealer_vehicles(text, text, timestamptz, uuid, integer) TO authenticated;',
    )
    const code = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
    expect(code).not.toMatch(/has_permission/i)
    expect(code).not.toMatch(
      /INSERT INTO public\.(permissions|role_permissions)/i,
    )
    expect(code).not.toMatch(/TO public/i)
    expect(code).not.toMatch(/\bTO anon\b/i)
  })

  it('es un solo BEGIN … COMMIT y no rellena nada de quotes', () => {
    expect(sql.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(sql.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(sql).not.toMatch(/UPDATE public\.quotes/i)
  })
})

describe('la migración del tipo (20261105135000)', () => {
  const sql = (): string => readMigration(TYPE_FILE)
  const code = (): string =>
    sql()
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
  const NEW_SIG =
    'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)'
  const OLD_SIG =
    'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer)'

  it('suelta la firma vieja y crea la nueva (no un CREATE OR REPLACE: sería una sobrecarga), en un solo BEGIN … COMMIT', () => {
    expect(code()).toContain(`DROP FUNCTION ${OLD_SIG};`)
    expect(code()).toMatch(/CREATE FUNCTION public\.search_dealer_vehicles\(/)
    expect(code()).not.toMatch(
      /CREATE OR REPLACE FUNCTION public\.search_dealer_vehicles/,
    )
    expect(sql().match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(sql().match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code()).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('REVOKE ALL … FROM PUBLIC y FROM anon con la firma completa de seis argumentos, y GRANT sólo a authenticated', () => {
    expect(sql()).toContain(`REVOKE ALL ON FUNCTION ${NEW_SIG} FROM PUBLIC;`)
    expect(sql()).toContain(`REVOKE ALL ON FUNCTION ${NEW_SIG} FROM anon;`)
    expect(sql()).toContain(
      `GRANT EXECUTE ON FUNCTION ${NEW_SIG} TO authenticated;`,
    )
    expect(code()).not.toMatch(/TO public/i)
    expect(code()).not.toMatch(/\bTO anon\b/i)
    expect(code()).not.toMatch(/has_permission/i)
  })

  it('conserva INVOKER, el search_path y el plan a medida, y no toca ninguna tabla ni política', () => {
    expect(code()).not.toMatch(/SECURITY DEFINER/i)
    expect(code()).toContain("SET search_path TO 'public'")
    expect(code()).toContain("SET plan_cache_mode TO 'force_custom_plan'")
    expect(code()).toContain('LANGUAGE plpgsql STABLE')
    expect(code()).not.toMatch(
      /CREATE POLICY|ALTER POLICY|ALTER TABLE|CREATE TABLE/i,
    )
  })
})

describe('la migración de los dos precios (20261105136000)', () => {
  const sql = (): string => readMigration(PRICES_FILE)
  const code = (): string =>
    sql()
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
  const SIG =
    'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)'

  it('recrea la RPC con la MISMA firma (DROP + CREATE: el tipo de retorno no cambia con OR REPLACE), en un solo BEGIN … COMMIT', () => {
    expect(code()).toContain(`DROP FUNCTION ${SIG};`)
    expect(code()).toMatch(/CREATE FUNCTION public\.search_dealer_vehicles\(/)
    expect(code()).not.toMatch(
      /CREATE OR REPLACE FUNCTION public\.search_dealer_vehicles/,
    )
    expect(sql().match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(sql().match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code()).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('REVOKE ALL … FROM PUBLIC y FROM anon con la firma completa, GRANT sólo a authenticated, y la función del trigger repite los suyos', () => {
    expect(sql()).toContain(`REVOKE ALL ON FUNCTION ${SIG} FROM PUBLIC;`)
    expect(sql()).toContain(`REVOKE ALL ON FUNCTION ${SIG} FROM anon;`)
    expect(sql()).toContain(
      `GRANT EXECUTE ON FUNCTION ${SIG} TO authenticated;`,
    )
    expect(sql()).toContain(
      'REVOKE ALL ON FUNCTION public.dealer_vehicles_price_date() FROM PUBLIC;',
    )
    expect(sql()).toContain(
      'REVOKE ALL ON FUNCTION public.dealer_vehicles_price_date() FROM anon;',
    )
    expect(code()).not.toMatch(/TO public/i)
    expect(code()).not.toMatch(/\bTO anon\b/i)
  })

  it('es aditiva: no borra columnas ni toca cotizaciones ni políticas, y conserva INVOKER, el search_path y el plan a medida', () => {
    expect(code()).not.toMatch(/DROP COLUMN/i)
    expect(code()).not.toMatch(/public\.quotes/i)
    expect(code()).not.toMatch(/CREATE POLICY|ALTER POLICY|DROP POLICY/i)
    expect(code()).not.toMatch(/SECURITY DEFINER/i)
    expect(code()).toContain("SET search_path TO 'public'")
    expect(code()).toContain("SET plan_cache_mode TO 'force_custom_plan'")
    expect(code()).toContain('LANGUAGE plpgsql STABLE')
  })

  it('el relleno copia el precio único al precio nuevo, sin pisar uno ya puesto, ANTES de redefinir el trigger de la fecha', () => {
    const c = code()
    const fill = c.indexOf('SET dealer_price_new_usd = dealer_price_usd')
    expect(fill).toBeGreaterThan(0)
    expect(c).toMatch(
      /WHERE dealer_price_usd IS NOT NULL\s+AND dealer_price_new_usd IS NULL;/,
    )
    expect(fill).toBeLessThan(
      c.indexOf('DROP TRIGGER trg_dealer_vehicles_price_date'),
    )
    expect(fill).toBeLessThan(
      c.indexOf(
        'CREATE OR REPLACE FUNCTION public.dealer_vehicles_price_date()',
      ),
    )
    expect(c).toContain(
      'ANALYZE public.dealer_vehicles (dealer_price_new_usd, dealer_price_used_usd);',
    )
  })

  it('el cuerpo de la RPC es el de 20261105135000: sólo cambian las líneas del precio (ni la paginación ni la búsqueda)', () => {
    const body = (text: string): string[] => {
      const start = text.indexOf(
        'CREATE FUNCTION public.search_dealer_vehicles(',
      )
      expect(start, 'la RPC no está').toBeGreaterThanOrEqual(0)
      const end = text.indexOf('\n$$;', start)
      return text
        .slice(start, end)
        .split('\n')
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter((l) => l !== '' && !l.startsWith('--'))
    }
    const was = body(readMigration(TYPE_FILE))
    const now = body(sql())
    const added = now.filter((l) => !was.includes(l))
    const removed = was.filter((l) => !now.includes(l))
    expect(removed.every((l) => l.includes('dealer_price_usd'))).toBe(true)
    expect(added.every((l) => l.includes('dealer_price_new_usd'))).toBe(true)
    expect(removed).toHaveLength(3)
    expect(added).toHaveLength(3)
    expect(now.length).toBe(was.length)
    // Y lo vigente es lo de esta migración.
    expect(sqlFunction('search_dealer_vehicles').src).toContain(
      's.dealer_price_new_usd, s.dealer_price_used_usd, s.dealer_price_at',
    )
  })
})

describe('la migración de los filtros de ficha (20261105138000)', () => {
  const sql = (): string => readMigration(FILTERS_FILE)
  const code = (): string =>
    sql()
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
  const OLD_SIG =
    'public.search_dealer_vehicles(text, text, timestamptz, uuid, integer, text)'
  const FACETS_SIG = 'public.dealer_filter_facets()'

  it('suelta la firma de seis y crea la de dieciocho (no un CREATE OR REPLACE: sería una sobrecarga), en un solo BEGIN … COMMIT', () => {
    expect(code()).toContain(`DROP FUNCTION ${OLD_SIG};`)
    expect(code()).toMatch(/CREATE FUNCTION public\.search_dealer_vehicles\(/)
    expect(code()).not.toMatch(/CREATE OR REPLACE FUNCTION/)
    expect(sql().match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(sql().match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code()).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('REVOKE ALL … FROM PUBLIC y FROM anon con la firma completa de las dos funciones, y GRANT sólo a authenticated', () => {
    for (const sig of [DEALER_SEARCH_SIGNATURE, FACETS_SIG]) {
      expect(sql(), sig).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
      expect(sql(), sig).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM anon;`)
      expect(sql(), sig).toContain(
        `GRANT EXECUTE ON FUNCTION ${sig} TO authenticated;`,
      )
    }
    expect(code()).not.toMatch(/TO public/i)
    expect(code()).not.toMatch(/\bTO anon\b/i)
    expect(code()).not.toMatch(/TO service_role/i)
    expect(code()).not.toMatch(/has_permission/i)
  })

  it('no toca tablas, políticas ni cotizaciones; INVOKER, el search_path y el plan a medida; ANALYZE al final (el índice de expresión nace sin estadísticas)', () => {
    expect(code()).not.toMatch(
      /CREATE POLICY|ALTER POLICY|DROP POLICY|ALTER TABLE|CREATE TABLE|DROP COLUMN/i,
    )
    expect(code()).not.toMatch(/public\.quotes/i)
    expect(code()).not.toMatch(/SECURITY DEFINER/i)
    expect(code()).toContain("SET search_path TO 'public'")
    expect(code()).toContain("SET plan_cache_mode TO 'force_custom_plan'")
    expect(code()).toContain('LANGUAGE plpgsql STABLE')
    expect(code()).toContain('LANGUAGE sql STABLE SECURITY INVOKER')
    const c = code()
    expect(c.indexOf('ANALYZE public.dealer_vehicles;')).toBeGreaterThan(
      c.lastIndexOf('CREATE INDEX'),
    )
    expect(c.match(/^CREATE INDEX /gm)).toHaveLength(16)
  })

  it('el cuerpo de la RPC es el de 20261105136000 más las líneas de los filtros: ni la paginación, ni la búsqueda, ni las guardas de antes cambian', () => {
    const body = (text: string): string[] => {
      const start = text.indexOf(
        'CREATE FUNCTION public.search_dealer_vehicles(',
      )
      expect(start, 'la RPC no está').toBeGreaterThanOrEqual(0)
      const end = text.indexOf('\n$$;', start)
      return text
        .slice(start, end)
        .split('\n')
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter((l) => l !== '' && !l.startsWith('--'))
    }
    const was = body(readMigration(PRICES_FILE))
    const now = body(sql())
    const added = now.filter((l) => !was.includes(l))
    const removed = was.filter((l) => !now.includes(l))
    // Sólo cambia la línea del sexto argumento, que ahora sigue con una coma.
    expect(removed).toEqual(['p_type text DEFAULT NULL'])
    expect(added).toContain('p_type text DEFAULT NULL,')
    const FILTER =
      /p_brands|p_models|p_year_|p_mileage_|p_price_|p_dealers|p_locations|p_colors|v_brand|v_model|v_dealer|v_location|v_color|v_pcond|v_pmin|v_pmax|x\.v|un rango con el mínimo|las millas y el precio|un filtro de texto|p_type text DEFAULT NULL,/
    for (const l of added) {
      expect(l, l).toMatch(FILTER)
    }
    // Lo que no es nuevo está en el mismo orden que antes. `END IF;` se cuenta aparte: cada guarda nueva (cuatro) cierra con uno.
    const endIf = (lines: string[]): number =>
      lines.filter((l) => l === 'END IF;').length
    expect(endIf(now)).toBe(endIf(was) + 4)
    const kept = (lines: string[], other: string[]): string[] =>
      lines.filter((l) => l !== 'END IF;' && other.includes(l))
    expect(kept(now, was)).toEqual(kept(was, now))
  })
})
