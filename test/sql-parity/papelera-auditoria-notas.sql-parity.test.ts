import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  historyFiles,
  papeleraAuditoriaNotasProbe,
  readMigration,
  sqlFunction,
} from './catalog'

/**
 * 20261008210000 (docs/papelera-vehiculos.md §6.5; docs/DECISIONES.md, 2026-10-09): la auditoría de la
 * purga (`vehicle_purged`) cuenta también las notas del bloc (`vehicle_notes`, todas: vivas y borradas)
 * y la chapería (`vehicle_bodywork`) de cada vehículo USA. La serie «chapería, llegadas y vencimientos»
 * agregó esas dos hijas de `vehicles`; se borraban bien por CASCADE pero el rastro de lo destruido no
 * las nombraba.
 *
 *  1. LA MIGRACIÓN. Aditiva, la última del orden, un solo BEGIN … COMMIT, aborta sin las dos tablas ni
 *     la anterior, una función con el ACL que ya tenía.
 *  2. EL DIFF. El cuerpo es el del esquema (ninguna migración posterior la redefinía) más DOS líneas en
 *     el `counts` de USA, y a lo sumo comentarios.
 *  3. LA CONDUCTA (`papelera-auditoria-notas-probe.ts`): el dueño y el job, USA, China y Oficina, el
 *     encolado del documento adjunto a una nota y el CASCADE. El resto de la purga lo sigue midiendo
 *     `trash-purge.sql-parity.test.ts`.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const FILE = '20261008210000_papelera_auditoria_notas.sql'
const ANTERIOR = '20261008200000_aviso_vencimientos_sin_fecha.sql'
/** La única que la sigue: sólo cierra el EXECUTE de tres funciones (cerrar-purga-directa.sql-parity.test.ts). */
const SIGUIENTE = '20261008220000_cerrar_purga_directa.sql'
const ESQUEMA = '20261007120000_esquema.sql'
const FN = '_trash_purge_one'
const SIGNATURE = 'public._trash_purge_one(p_batch_id uuid, p_actor uuid)'
const HEAD_ESQUEMA = 'CREATE FUNCTION public._trash_purge_one('
const HEAD = 'CREATE OR REPLACE FUNCTION public._trash_purge_one('

/** Las dos líneas nuevas, como quedan (recortadas). */
const NOTES =
  "'notes',         (select count(*) from public.vehicle_notes         where vehicle_id = v_root.id),"
const BODYWORK =
  "'bodywork',      (select count(*) from public.vehicle_bodywork      where vehicle_id = v_root.id),"

/** Las diez claves de USA de antes, y las de China y Oficina, que no cambian. */
const USA_KEYS_BEFORE = [
  'customs',
  'documents',
  'expenses',
  'follow_ups',
  'interests',
  'payments',
  'quotes',
  'reservations',
  'shipments',
  'state_history',
]

const migration = readMigration(FILE)
const code = migration.replace(/^--.*$/gm, '')
/** Las del aplastado no están en `historyFiles()`: se leen directo. */
const esquema = readFileSync(
  path.resolve(import.meta.dirname, '../../supabase/migrations', ESQUEMA),
  'utf8',
)
const probe = papeleraAuditoriaNotasProbe()

/** El cuerpo, entre `AS $$` y `$$;`, de la definición que empieza con `head`. */
function bodyOf(sql: string, head: string): string {
  const start = sql.indexOf(head)
  expect(start, `no está «${head}»`).toBeGreaterThanOrEqual(0)
  expect(sql.indexOf(head, start + 1), `«${head}» está dos veces`).toBe(-1)
  const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
  return sql.slice(bodyStart, sql.indexOf('\n$$;', start))
}

/** De la cabecera hasta `AS $$`: firma, lenguaje, seguridad y search_path. */
function preambleOf(sql: string, head: string): string {
  const start = sql.indexOf(head) + head.length
  return sql.slice(start, sql.indexOf('AS $$', start)).trim()
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())
const codeLines = (text: string) =>
  lines(text).filter((l) => l !== '' && !l.startsWith('--'))

/** Subsecuencia común más larga: qué se quitó y qué se agregó. */
function diffLines(before: string[], after: string[]) {
  const n = before.length
  const m = after.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  )
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] =
        before[i] === after[j]
          ? lcs[i + 1]![j + 1]! + 1
          : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
    }
  }
  const added: string[] = []
  const removed: string[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && before[i] === after[j]) {
      i++
      j++
    } else if (j < m && (i >= n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      added.push(after[j]!)
      j++
    } else {
      removed.push(before[i]!)
      i++
    }
  }
  return { added, removed }
}

describe('la migración', () => {
  it('va después de la del aviso sin fecha, sólo la sigue la que cierra la purga directa, y es un solo BEGIN … COMMIT, sin EXECUTE format', () => {
    const files = historyFiles()
    // Y después de ésa, 20261009120000_web_revalidate_profiles.sql (el trigger de profiles),
    // 20261010120000_whatsapp_unificado.sql (sólo datos de profiles) y 20261030120000_compra_directa_usa.sql (quotes, fórmulas y presentación de Compra directa USA; nada de logística ni papelera) y 20261030130000_tarjeta_compra_directa_usa.sql (su plantilla de tarjeta) y 20261030140000_tarjeta_compra_directa_usa_v2.sql (su v2: sólo filas de quote_card_template_versions) y 20261030150000_clave_origen_vehiculos.sql (la clave de origen de vehicles: columna, trigger e índice; no toca la papelera ni la logística) y 20261030160000_precio_publico_por_lotes.sql (apply_vehicle_public_prices y los índices parciales por id: escribe sólo las seis columnas del precio público de filas vivas) y 20261030160000_precio_publico_por_lotes.sql (apply_vehicle_public_prices y los índices parciales por id: escribe sólo las seis columnas del precio público de filas vivas) y 20261030170000_facetas_filtro_vehiculos.sql (vehicle_filter_facets, INVOKER, y tres índices parciales de vehicles: sólo lee valores distintos de filas vivas) y 20261031120000_papelera_en_el_cotizador.sql (P4: vehicle_trash_lookup, DEFINER de sólo lectura, dos índices parciales de vehicles y trash_restore_preview redefinida —sólo lectura: el listado repetido bloquea y dice qué vuelve—; no toca la purga, la auditoría ni la logística) y 20261031130000_mensaje_preventa_compra_dealer.sql (convert_quote_to_sale con un solo mensaje cambiado: no toca la papelera ni la logística) y 20261031140000_transporte_dealer_tarifas.sql (agrega price_20/price_40 a transport_rates y la ruta dealer; no toca la papelera ni la logística) y 20261104120000_dealer_pareja.sql (la pareja 20/40 de Compra dealer USA: dos columnas de quotes, su chequeo diferido y la RPC; redefine quotes_set_updated_at —que sigue nombrando las tres columnas de la papelera—, delete_quote y set_quote_status; no toca la purga, la auditoría ni la logística) y 20261104130000_dealer_pareja_listado.sql (el índice del orden de /cotizaciones sobre quotes y un REVOKE de la función de trigger de la pareja; no toca la purga, la auditoría ni la logística) y 20261104140000_contenedor_en_pies.sql (el contenedor dealer en «pies»: reemplaza texto en filas de quote_card_template_versions y quote_formula_versions y redefine delete_quote con dos mensajes cambiados; no toca la purga, la auditoría ni la logística); ninguna toca la purga ni la auditoría de la papelera.
    expect(files.at(-25)).toBe(SIGUIENTE)
    expect(files.at(-26)).toBe(FILE)
    expect(files.at(-27)).toBe(ANTERIOR)
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('ninguna migración posterior al esquema redefinía la función: el cuerpo de partida es el del esquema', () => {
    const redefining = historyFiles().filter((f) =>
      /CREATE (OR REPLACE )?FUNCTION "?public"?\."?_trash_purge_one"?\(/.test(
        readMigration(f),
      ),
    )
    // En el historial congelado vive la original (20260918160000), anterior al aplastado; después del
    // aplastado, sólo ésta.
    expect(redefining.filter((f) => f > ESQUEMA)).toEqual([FILE])
  })

  it('el DO aborta sin vehicle_notes, sin vehicle_bodywork o sin la anterior del orden (20261008200000)', () => {
    expect(code).toMatch(
      /IF to_regclass\('public\.vehicle_notes'\) IS NULL THEN\s+RAISE EXCEPTION 'Falta 20261008100000/,
    )
    expect(code).toMatch(
      /IF to_regclass\('public\.vehicle_bodywork'\) IS NULL THEN\s+RAISE EXCEPTION 'Falta 20261008120000/,
    )
    expect(code).toMatch(
      /prosrc LIKE '%bool_and\(vd\.expires_on is not null\)%'\s+\) THEN\s+RAISE EXCEPTION 'Falta 20261008200000/,
    )
  })

  it('la cabecera dice que aplicarla no purga nada, de qué depende, y trae los SELECT de solo lectura de antes y de después', () => {
    expect(migration).toMatch(/APLICARLA NO PURGA NADA/)
    expect(migration).toMatch(/DEPENDE de 20261008100000/)
    expect(migration).toMatch(/AS funcion_existe,/)
    expect(migration).toMatch(/AS sin_notas,/)
    expect(migration).toMatch(/AS aviso_sin_fecha,/)
    expect(migration).toMatch(/AS con_notas,/)
    expect(migration).toMatch(/AS con_chaperia,/)
    expect(migration).toMatch(/AS anon_ejecuta,/)
    expect(migration.match(/AS lotes_en_papelera;/g)).toHaveLength(2)
    expect(migration).toMatch(/pg_get_functiondef/)
  })

  it('reemplaza UNA función (CREATE OR REPLACE) y nada más: sin tabla, política, trigger, cron ni GRANT de tabla', () => {
    const defined = [
      ...code.matchAll(
        /CREATE (?:OR REPLACE )?FUNCTION\s+"?public"?\."?(\w+)/g,
      ),
    ].map((m) => m[1])
    expect(defined).toEqual([FN])
    expect(code).toContain(HEAD)
    expect(code).not.toMatch(/CREATE\s+(TABLE|POLICY|TRIGGER|TYPE)/i)
    expect(code).not.toMatch(/ALTER\s+(TABLE|POLICY)/i)
    expect(code).not.toMatch(/cron\./i)
    expect(code).not.toMatch(/GRANT\s+[^;]*ON\s+TABLE\b/i)
  })

  // «De hoy» = al momento de esta migración. 20261008220000 le cierra después el EXECUTE a authenticated
  // (cerrar-purga-directa.sql-parity.test.ts); esta migración sigue copiando el ACL que tenía.
  it('el ACL es el de hoy: los mismos REVOKE/GRANT del esquema, más el REVOKE a anon de la red', () => {
    const acl = esquema.slice(
      esquema.indexOf(
        `-- Name: FUNCTION _trash_purge_one(p_batch_id uuid, p_actor uuid); Type: ACL;`,
      ),
    )
    // El bloque del volcado: la línea `-- Name`, `--`, una vacía, y los REVOKE/GRANT hasta la próxima vacía.
    const block: string[] = []
    for (const l of acl.split('\n').slice(3)) {
      if (!l.trim()) {
        break
      }
      block.push(l)
    }
    expect(block).toEqual([
      `REVOKE ALL ON FUNCTION ${SIGNATURE} FROM PUBLIC;`,
      `GRANT ALL ON FUNCTION ${SIGNATURE} TO authenticated;`,
      `GRANT ALL ON FUNCTION ${SIGNATURE} TO service_role;`,
    ])
    const mine = migration.split('\n').filter((l) => /^(REVOKE|GRANT) /.test(l))
    expect(mine).toEqual([
      block[0],
      `REVOKE ALL ON FUNCTION ${SIGNATURE} FROM anon;`,
      block[1],
      block[2],
    ])
  })

  it('misma firma, SECURITY DEFINER, search_path=public y OWNER que en el esquema', () => {
    expect(preambleOf(migration, HEAD)).toBe(preambleOf(esquema, HEAD_ESQUEMA))
    const fn = sqlFunction(FN)
    // El DEFAULT de p_actor lo fija el preámbulo de arriba: el catálogo da los argumentos sin defaults.
    expect(fn.args).toBe('p_batch_id uuid, p_actor uuid')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toEqual(['search_path=public'])
    expect(migration).toContain(
      `ALTER FUNCTION ${SIGNATURE} OWNER TO postgres;`,
    )
  })

  it('el COMMENT es el de antes más una frase sobre los dos conteos nuevos', () => {
    const comment = (sql: string) =>
      sql.match(
        /COMMENT ON FUNCTION public\._trash_purge_one\(p_batch_id uuid, p_actor uuid\) IS '([^\n]*)';/,
      )?.[1] ?? ''
    const before = comment(esquema)
    const after = comment(migration)
    expect(before).not.toBe('')
    const added =
      ' Los conteos de la auditoría de un vehículo USA incluyen, desde 20261008210000, notes (todas las notas del bloc, también las borradas) y bodywork (la chapería, 0 o 1).'
    expect(after).toContain(added)
    expect(after.replace(added, '')).toBe(before)
  })
})

describe('el diff contra el cuerpo vigente (20261007120000_esquema.sql)', () => {
  const beforeText = bodyOf(esquema, HEAD_ESQUEMA)
  const afterText = bodyOf(migration, HEAD)
  const after = codeLines(afterText)

  it('código: no se quita ni se cambia ninguna línea, y se agregan exactamente las dos de counts', () => {
    const diff = diffLines(codeLines(beforeText), after)
    expect(diff.removed).toEqual([])
    expect(diff.added).toEqual([NOTES, BODYWORK])
  })

  it('texto completo: además de esas dos, sólo una línea de comentario', () => {
    const diff = diffLines(lines(beforeText), lines(afterText))
    expect(diff.removed).toEqual([])
    expect(diff.added).toHaveLength(3)
    expect(diff.added.filter((l) => !l.startsWith('--'))).toEqual([
      NOTES,
      BODYWORK,
    ])
  })

  it('las dos líneas van en el counts de USA, entre customs e interests', () => {
    const at = after.indexOf(NOTES)
    expect(after[at - 1]).toMatch(/^'customs',/)
    expect(after[at + 1]).toBe(BODYWORK)
    expect(after[at + 2]).toMatch(/^'interests',/)
    // Una sola vez cada una: ni China ni Oficina las cuentan.
    expect(afterText.split('public.vehicle_notes').length - 1).toBe(1)
    expect(afterText.split('public.vehicle_bodywork').length - 1).toBe(1)
  })

  it('el catálogo (la base de verdad) trae el cuerpo de esta migración', () => {
    expect(sqlFunction(FN).src.trim()).toBe(afterText.trim())
  })
})

describe('la conducta (sonda): la purga de un USA con notas y chapería', () => {
  const c = probe.conTodo

  it('se sembraron tres notas —una borrada, una de fase, una con documento— y la chapería', () => {
    expect(c.seeded).toEqual({
      notes: 3,
      notesDeleted: 1,
      notesPhase: 1,
      notesWithDocument: 1,
      noteDocumentLinks: 1,
      bodywork: 1,
    })
  })

  it('su fila vehicle_purged trae notes = 3 (la borrada también) y bodywork = 1', () => {
    expect(c.auditRows).toBe(1)
    expect(c.origin).toBe('usa')
    expect(c.counts['notes']).toBe(3)
    expect(c.counts['bodywork']).toBe(1)
  })

  it('el resto de counts es igual que antes: las diez claves de siempre, con lo que había en cada hija', () => {
    expect(Object.keys(c.preCounts).sort()).toEqual(USA_KEYS_BEFORE)
    expect(Object.keys(c.counts).sort()).toEqual(
      [...USA_KEYS_BEFORE, 'bodywork', 'notes'].sort(),
    )
    const rest = Object.fromEntries(
      Object.entries(c.counts).filter(
        ([k]) => k !== 'notes' && k !== 'bodywork',
      ),
    )
    expect(rest).toEqual(c.preCounts)
    // No es un vehículo en cero: la sonda tiene un documento y un cambio de fase.
    expect(c.preCounts['documents']).toBe(1)
    expect(c.preCounts['state_history']).toBe(1)
  })

  it('la purgó el dueño: actor_id es el dueño y lo que devuelve no cambió de forma', () => {
    expect(c.actorIsOwner).toBe(true)
    expect(c.purged).toBe(true)
    expect(c.purgeResultKeys).toEqual(['deleted', 'purged', 'queued_objects'])
    expect(c.deleted).toEqual({ usa: 1, china: 0, oficina: 0, quotes: 0 })
    expect(c.batchStatus).toBe('purged')
  })

  it('el archivo del documento adjunto a la nota se encola en storage_gc_queue, como el de cualquier documento', () => {
    expect(c.noteDocumentQueued).toBe(true)
    expect(c.queuedObjects).toBe(1)
  })

  it('después del DELETE no queda nada: ni el vehículo, ni las notas, ni sus vínculos, ni la chapería', () => {
    expect(c.after).toEqual({
      vehicle: 0,
      notes: 0,
      noteDocumentLinks: 0,
      bodywork: 0,
      documents: 0,
      stateHistory: 0,
    })
  })
})

describe('la conducta (sonda): el job, un USA vacío, China y Oficina', () => {
  it('el job purgó los tres lotes vencidos y ninguno falló', () => {
    expect(probe.cron).toEqual({ purged: 3, failed: 0 })
  })

  it('un USA sin notas ni chapería: notes = 0 y bodywork = 0, con actor NULL (el job)', () => {
    expect(probe.vacio.auditRows).toBe(1)
    expect(probe.vacio.actorIsNull).toBe(true)
    expect(probe.vacio.vehicleGone).toBe(true)
    expect(probe.vacio.counts).toEqual({
      ...Object.fromEntries(USA_KEYS_BEFORE.map((k) => [k, 0])),
      notes: 0,
      bodywork: 0,
    })
  })

  it('China: los conteos de siempre, sin las claves nuevas', () => {
    expect(probe.china).toEqual({
      origin: 'china',
      counts: { quotes: 0, images: 1, files: 1 },
      auditRows: 1,
      actorIsNull: true,
      gone: true,
    })
  })

  it('Oficina: los conteos de siempre, sin las claves nuevas', () => {
    expect(probe.oficina).toEqual({
      origin: 'oficina',
      counts: { quotes: 0, images: 1 },
      auditRows: 1,
      actorIsNull: true,
      gone: true,
    })
  })
})
