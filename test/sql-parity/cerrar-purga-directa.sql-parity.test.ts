import { describe, expect, it } from 'vitest'

import { cerrarPurgaDirectaProbe, historyFiles, readMigration } from './catalog'

/**
 * 20261008220000 (docs/papelera-vehiculos.md §6, §10; docs/DECISIONES.md, 2026-10-09): `authenticated` ya no
 * ejecuta `_trash_purge_one` ni los dos ayudantes internos de la papelera (`_trash_preview`,
 * `_trash_traveling_quote_ids`). Hasta entonces cualquier usuario autenticado —el bloqueado también—
 * purgaba un lote por /rest/v1/rpc/_trash_purge_one al instante: sin esperar los 30 días, sin ser el dueño
 * y con el `p_actor` que quisiera en la auditoría.
 *
 *  1. LA MIGRACIÓN. Independiente (un solo BEGIN … COMMIT, un DO que sólo mira que existan las tres
 *     funciones, sin depender de la serie), el REVOKE estático con firma completa para PUBLIC, anon y
 *     authenticated, GRANT sólo a service_role, y sin tocar ninguna otra función.
 *  2. LA CONDUCTA (`cerrar-purga-directa-probe.ts`, contra la base): la llamada directa de cada rol da 42501
 *     y el lote sigue en la papelera; el ACL; y lo que tiene que seguir andando.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const FILE = '20261008220000_cerrar_purga_directa.sql'
const migration = readMigration(FILE)
const code = migration.replace(/^--.*$/gm, '')
const probe = cerrarPurgaDirectaProbe()

const CLOSED = [
  'public._trash_purge_one(p_batch_id uuid, p_actor uuid)',
  'public._trash_preview(p_roots jsonb)',
  'public._trash_traveling_quote_ids(p_roots jsonb)',
]

describe('la migración', () => {
  it('es independiente: un solo BEGIN … COMMIT, un DO que sólo mira las tres funciones, y es la última', () => {
    // La siguen 20261009120000_web_revalidate_profiles.sql (el trigger de profiles), 20261010120000_whatsapp_unificado.sql
    // (sólo datos de profiles) y 20261030120000_compra_directa_usa.sql (quotes, fórmulas y presentación de Compra directa USA; nada de logística ni papelera) y 20261030130000_tarjeta_compra_directa_usa.sql (su plantilla de tarjeta) y 20261030140000_tarjeta_compra_directa_usa_v2.sql (su v2: sólo filas de quote_card_template_versions) y 20261030150000_clave_origen_vehiculos.sql (la clave de origen de vehicles: columna, trigger e índice; no toca la papelera ni la logística) y 20261030160000_precio_publico_por_lotes.sql (apply_vehicle_public_prices y los índices parciales por id: escribe sólo las seis columnas del precio público de filas vivas) y 20261030160000_precio_publico_por_lotes.sql (apply_vehicle_public_prices y los índices parciales por id: escribe sólo las seis columnas del precio público de filas vivas) y 20261030170000_facetas_filtro_vehiculos.sql (vehicle_filter_facets, INVOKER, y tres índices parciales de vehicles: sólo lee valores distintos de filas vivas) y 20261031120000_papelera_en_el_cotizador.sql (P4: vehicle_trash_lookup, DEFINER de sólo lectura, dos índices parciales de vehicles y trash_restore_preview redefinida —sólo lectura: el listado repetido bloquea y dice qué vuelve—; no toca la purga, la auditoría ni la logística) y 20261031130000_mensaje_preventa_compra_dealer.sql (convert_quote_to_sale con un solo mensaje cambiado: no toca la papelera ni la logística) y 20261031140000_transporte_dealer_tarifas.sql (agrega price_20/price_40 a transport_rates y la ruta dealer; no toca la papelera ni la logística) y 20261104120000_dealer_pareja.sql (la pareja 20/40 de Compra dealer USA: dos columnas de quotes, su chequeo diferido y la RPC; redefine quotes_set_updated_at —que sigue nombrando las tres columnas de la papelera—, delete_quote y set_quote_status; no toca la purga, la auditoría ni la logística) y 20261104130000_dealer_pareja_listado.sql (el índice del orden de /cotizaciones sobre quotes y un REVOKE de la función de trigger de la pareja; no toca la purga, la auditoría ni la logística) y 20261104140000_contenedor_en_pies.sql (el contenedor dealer en «pies»: reemplaza texto en filas de quote_card_template_versions y quote_formula_versions y redefine delete_quote con dos mensajes cambiados; no toca la purga, la auditoría ni la logística); y 20261105120000_catalogo_dealer.sql (las tablas del catálogo dealer, su bucket, una columna de quotes y la RPC de la lista; ninguna toca la purga ni la auditoría de la papelera) y 20261105130000_catalogo_bloqueo.sql (sólo ALTER POLICY: suma el bloqueo a las políticas de escritura del catálogo China y Oficina; no toca la purga ni la auditoría de la papelera) y 20261105140000_bloqueo_api.sql (candados RESTRICTIVE por tabla y `assert_not_blocked()` como primera sentencia de diez RPC; redefine `trash_purge_due` y `trash_storage_gc_dispatch` sólo para sumarles esa línea: no toca `_trash_purge_one`, la purga ni la auditoría de la papelera) y 20261105150000_bloqueo_api_lecturas.sql (una guarda de bloqueo en trece funciones DEFINER de lectura y el cierre de sesiones de `set_user_blocked`; ninguna toca la papelera) y 20261105136000_dealer_precio_nuevo_usado.sql (dos columnas de precio en dealer_vehicles, su relleno, el trigger de la fecha y search_dealer_vehicles) y 20261105138000_dealer_filtros_ficha.sql (los filtros de ficha de search_dealer_vehicles, dealer_filter_facets e índices de dealer_vehicles: INVOKER de sólo lectura) ; ninguna toca la purga ni la auditoría de la papelera.
    expect(historyFiles().at(-26)).toBe(FILE)
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
    const checked = [...code.matchAll(/to_regprocedure\('([^']+)'\)/g)].map(
      (m) => m[1],
    )
    expect(checked).toEqual([
      'public._trash_purge_one(uuid,uuid)',
      'public._trash_preview(jsonb)',
      'public._trash_traveling_quote_ids(jsonb)',
    ])
    // Ninguna tabla ni función de la serie «chapería, llegadas y vencimientos».
    expect(code).not.toMatch(
      /to_regclass|vehicle_notes|vehicle_bodywork|notify_document_expiry/,
    )
  })

  it('sólo cambia ACL y un COMMENT: ni crea nada ni redefine un cuerpo', () => {
    expect(code).not.toMatch(
      /CREATE\s+(OR\s+REPLACE\s+)?(FUNCTION|TABLE|POLICY|TRIGGER|TYPE|VIEW)/i,
    )
    expect(code).not.toMatch(/ALTER\s+(TABLE|POLICY|FUNCTION)/i)
    expect(code).not.toMatch(/cron\./i)
    const comments = [...code.matchAll(/COMMENT ON FUNCTION ([^\s(]+)/g)].map(
      (m) => m[1],
    )
    expect(comments).toEqual(['public._trash_purge_one'])
  })

  it('cada función: REVOKE de PUBLIC, anon y authenticated, y GRANT sólo a service_role', () => {
    const mine = migration.split('\n').filter((l) => /^(REVOKE|GRANT) /.test(l))
    expect(mine).toEqual(
      CLOSED.flatMap((sig) => [
        `REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`,
        `REVOKE ALL ON FUNCTION ${sig} FROM anon;`,
        `REVOKE ALL ON FUNCTION ${sig} FROM authenticated;`,
        `GRANT ALL ON FUNCTION ${sig} TO service_role;`,
      ]),
    )
  })

  it('el COMMENT de _trash_purge_one ya no dice «sin GRANT»: dice que no comprueba quién llama', () => {
    const comment =
      code.match(
        /COMMENT ON FUNCTION public\._trash_purge_one\(p_batch_id uuid, p_actor uuid\) IS '([^\n]*)';/,
      )?.[1] ?? ''
    expect(comment).not.toBe('')
    expect(comment).not.toContain('sin GRANT')
    expect(comment).toContain('NO comprueba quién llama')
    expect(comment).toContain('trash_purge_due')
    expect(comment).toContain('trash_purge_batch')
  })
})

describe('la llamada directa por la API', () => {
  const ROLES = ['owner', 'admin', 'advisor', 'blocked', 'anon'] as const

  it.each(ROLES)(
    '%s: _trash_purge_one, _trash_preview y _trash_traveling_quote_ids dan 42501',
    (role) => {
      const d = probe.direct[role]
      expect(d.purgeOne).toBe('42501')
      expect(d.preview).toBe('42501')
      expect(d.travelingQuoteIds).toBe('42501')
    },
  )

  it.each(ROLES)(
    '%s: el lote sigue en la papelera después del intento',
    (role) => {
      expect(probe.direct[role].batchStillTrashed).toBe(true)
    },
  )

  it('el ACL: las tres cerradas sólo para service_role; las dos de la cadena y trash_purge_due, como antes', () => {
    // [authenticated, anon, service_role]
    expect(probe.acl).toEqual({
      'public._trash_purge_one(uuid,uuid)': [false, false, true],
      'public._trash_preview(jsonb)': [false, false, true],
      'public._trash_traveling_quote_ids(jsonb)': [false, false, true],
      // INVOKER las llaman (logistics_chain_summary, logistics_inbox_facts, vehicle_customs_facts,
      // _vehicle_field_is_set): corren como authenticated y necesitan el EXECUTE. Traen su gate adentro.
      'public._vehicle_parts_wait(uuid,uuid)': [true, false, true],
      'public._vehicle_customs_fact(uuid,text)': [true, false, true],
      // NO se tocó (docs/DECISIONES.md, 2026-10-09): sólo la llama el job, pero su ACL queda a decisión.
      'public.trash_purge_due(integer)': [true, false, true],
      // Los envoltorios públicos que la UI sí llama.
      'public.trash_purge_batch(uuid)': [true, false, true],
      'public.trash_preview(jsonb)': [true, false, true],
    })
  })
})

describe('lo que tiene que seguir andando', () => {
  it('trash_preview (el envoltorio DEFINER) sigue llamando a los ayudantes: dueño, admin y asesor reciben la raíz', () => {
    expect(probe.legit.previewByRole).toEqual({
      owner: { roots: 1 },
      admin: { roots: 1 },
      advisor: { roots: 1 },
    })
  })

  it('trash_vehicles y trash_bulk_candidates, como admin, siguen funcionando', () => {
    expect(probe.legit.trashVehiclesByAdmin.batchCreated).toBe(true)
    expect(probe.legit.bulkCandidatesRows).toBe(1)
  })

  it('trash_purge_batch: el dueño purga antes de tiempo; el admin y el asesor siguen negados con su mensaje', () => {
    expect(probe.legit.ownerEarlyPurge).toEqual({
      purged: true,
      batchStatus: 'purged',
    })
    const msg = 'Vaciar la papelera antes de tiempo es sólo del dueño.'
    expect(probe.legit.adminPurge).toEqual({
      message: msg,
      batchStatus: 'trashed',
    })
    expect(probe.legit.advisorPurge).toEqual({
      message: msg,
      batchStatus: 'trashed',
    })
  })

  it('trash_purge_due y el comando literal del job papelera-purgar purgan un lote vencido (corren como postgres)', () => {
    expect(probe.legit.jobFunction).toEqual({
      purged: 1,
      batchStatus: 'purged',
    })
    expect(probe.legit.cronCommand).toEqual({
      command: 'select public.trash_purge_due();',
      purged: 1,
      batchStatus: 'purged',
    })
  })
})
