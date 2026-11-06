import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  documentosVencidosProbe,
  functionsMentioning,
  historyFiles,
  readMigration,
  sqlCheckConstraint,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'
import type { DocumentosVencidosMismoComportamiento } from '../../../../test/sql-parity/documentos-vencidos-probe'

/**
 * Paso 4 de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §4 y
 * §13; docs/DECISIONES.md, 2026-10-08): UN DOCUMENTO VENCIDO NO CUENTA. La decisión del dueño (D6): un
 * vencido cuenta como si faltara; «bloqueante» es el interruptor de siempre del requisito; un documento
 * que vence con el vehículo adentro no mueve a nadie y lo deja «fuera de regla».
 *
 * Es el paso de mayor radio de la serie: vuelve a redefinir `change_vehicle_state` y toca las copias de
 * la cuenta de documentos. Cuatro redes:
 *
 *  1. EL TEXTO. Cada función redefinida parte de su cuerpo vigente y la diferencia es UNA línea agregada
 *     (dos en la Cadena, que cuenta en dos lugares), ninguna quitada. La línea es la misma en todas.
 *  2. QUIÉN NOMBRA `vehicle_documents`. La lista sale del catálogo entero, no de un grep del repo: cada
 *     función está decidida (es la cuenta y lleva la línea, o no lo es). Una nueva es roja.
 *  3. LA CONDUCTA (`test/sql-parity/documentos-vencidos-probe.ts`). Con todos los vencimientos en NULL
 *     —producción— todo da lo mismo que antes de la migración (`documentos-vencidos.pre.json`, la misma
 *     sonda corrida sobre la base SIN esta migración). Y con fecha: la RPC, «fuera de regla», los
 *     lectores, H2, la auditoría, el CHECK y el borde de las 20:00 de La Paz.
 *  4. LA PERMANENCIA (H2): `expires_on` no dispara los triggers de `vehicle_documents`, como `status`.
 *
 * Si el seed de producción cambia, el golden deja de describir «lo de antes»: se vuelve a capturar
 * corriendo la sonda sobre una base sin esta migración, no se edita a mano.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const FILE = '20261008150000_documentos_vencidos.sql'
const UMBRAL = '20261008130000_umbral_por_requisito.sql'
const CHAPERIA_REQUISITO = '20261008140000_chaperia_requisito.sql'
const ESQUEMA = '20261007120000_esquema.sql'
/** El paso 5 (qué vence, avisos y pedir la renovación). */
const PASO_5 = [
  '20261008160000_notification_type_vencimientos.sql',
  '20261008161000_documentos_vencimiento_config.sql',
]
/** El aviso «Fuera de regla» que distingue el vencido (fuera-de-regla-vencidos.sql-parity.test.ts). */
const AVISO_VENCIDOS = '20261008170000_fuera_de_regla_vencidos.sql'
const PAGOS_ADMIN = '20261008180000_pagos_admin.sql'
const PAGOS_CONFIRMACION = '20261008190000_pagos_confirmacion.sql'
const AVISO_SIN_FECHA = '20261008200000_aviso_vencimientos_sin_fecha.sql'
const PAPELERA_AUDITORIA = '20261008210000_papelera_auditoria_notas.sql'
const CERRAR_PURGA_DIRECTA = '20261008220000_cerrar_purga_directa.sql'
const migration = readMigration(FILE)
const code = migration.replace(/^--.*$/gm, '')
/** Las del aplastado no están en `historyFiles()`: se leen directo. */
const esquema = readFileSync(
  path.resolve(import.meta.dirname, '../../../../supabase/migrations', ESQUEMA),
  'utf8',
)
const textOf = (file: string) =>
  file === ESQUEMA ? esquema : readMigration(file)

/** La línea, como queda en cada copia (recortada). */
const RULE =
  "and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)"

/** El cuerpo, entre `AS $$` y `$$;`, de la definición que empieza con `head`. */
function bodyOf(sql: string, head: string): string {
  const start = sql.indexOf(head)
  expect(start, `no está «${head}»`).toBeGreaterThanOrEqual(0)
  expect(sql.indexOf(head, start + 1), `«${head}» está dos veces`).toBe(-1)
  const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
  return sql.slice(bodyStart, sql.indexOf('\n$$;', start))
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())

/** Subsecuencia común más larga: qué se quitó y qué se agregó (la de vehicle-notes.sql-parity). */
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

interface Case {
  fn: string
  /** El archivo que define el cuerpo vigente de partida, y su cabecera ahí. */
  previous: string
  previousHead: string
  /** La cabecera en esta migración. */
  head: string
  /** Cuántas veces cuenta aprobados (la Cadena, dos: el progreso y «bloqueado»). */
  uses: number
  /** La firma completa del REVOKE. */
  signature: string
}

const SCOPE =
  '(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[])'

const CASES: Case[] = [
  {
    fn: 'change_vehicle_state',
    previous: UMBRAL,
    previousHead: 'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"(',
    head: 'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"(',
    uses: 1,
    signature: '"public"."change_vehicle_state"("uuid", "uuid", "text")',
  },
  {
    fn: '_vehicle_doc_requirement_counts',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public._vehicle_doc_requirement_counts(',
    head: 'CREATE OR REPLACE FUNCTION public._vehicle_doc_requirement_counts(',
    uses: 1,
    signature:
      'public._vehicle_doc_requirement_counts(p_vehicle_id uuid, p_state_id uuid)',
  },
  {
    fn: '_vehicle_doc_matching_count',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public._vehicle_doc_matching_count(',
    head: 'CREATE OR REPLACE FUNCTION public._vehicle_doc_matching_count(',
    uses: 1,
    signature:
      'public._vehicle_doc_matching_count(p_vehicle_id uuid, p_document_type_id uuid, p_allowed_mime_types text[])',
  },
  {
    fn: 'logistics_admin_operations_facts',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public.logistics_admin_operations_facts(',
    head: 'CREATE OR REPLACE FUNCTION public.logistics_admin_operations_facts(',
    uses: 1,
    signature: 'public.logistics_admin_operations_facts(p_scan_limit integer)',
  },
  {
    fn: 'logistics_document_coverage',
    previous: ESQUEMA,
    previousHead: 'CREATE FUNCTION public.logistics_document_coverage(',
    head: 'CREATE OR REPLACE FUNCTION public.logistics_document_coverage(',
    uses: 1,
    signature: `public.logistics_document_coverage${SCOPE}`,
  },
  {
    fn: 'logistics_chain_summary',
    previous: UMBRAL,
    previousHead: 'CREATE OR REPLACE FUNCTION public.logistics_chain_summary(',
    head: 'CREATE OR REPLACE FUNCTION public.logistics_chain_summary(',
    uses: 2,
    signature: `public.logistics_chain_summary${SCOPE}`,
  },
  {
    fn: 'logistics_inbox_facts',
    previous: UMBRAL,
    previousHead: 'CREATE OR REPLACE FUNCTION public.logistics_inbox_facts(',
    head: 'CREATE OR REPLACE FUNCTION public.logistics_inbox_facts(',
    uses: 1,
    signature:
      'public.logistics_inbox_facts(p_scoped boolean, p_today date, p_eta_warn_days integer)',
  },
]

describe('la migración', () => {
  it('va después del 3b, sólo la siguen las dos del paso 5, la del aviso de vencidos, la de pagos del admin, la de confirmar pagos, la del aviso sin fecha, la de la auditoría de la purga y la que cierra la purga directa, y es un solo BEGIN … COMMIT', () => {
    const files = historyFiles()
    const at = files.indexOf(FILE)
    expect(files[at - 1]).toBe(CHAPERIA_REQUISITO)
    // Ni el paso 5 (documentos-renovacion.sql-parity.test.ts) ni el aviso de vencidos
    // (fuera-de-regla-vencidos.sql-parity.test.ts) redefinen ninguna de sus funciones, y la de pagos
    // del admin (vehiculos/lib/payments-admin.sql-parity.test.ts) sólo toca políticas de vehicle_payments, y la de
    // confirmar pagos (payments-confirmation.sql-parity.test.ts) sólo agrega un trigger sobre esa tabla, y la del
    // aviso sin fecha (aviso-vencimientos-sin-fecha.sql-parity.test.ts) sólo agrega una cláusula a notify_document_expiry,
    // y la de la auditoría de la purga (papelera-auditoria-notas.sql-parity.test.ts) sólo suma dos conteos a _trash_purge_one,
    // y la última (cerrar-purga-directa.sql-parity.test.ts) sólo cierra el EXECUTE de tres funciones, y la última (catalogo-dealer.sql-parity.test.ts, 20261105120000) sólo agrega las tablas del catálogo dealer, su bucket, una columna de quotes y la RPC de la lista, y la de después (catalog-blocked.sql-parity.test.ts, 20261105130000) sólo suma el bloqueo a las políticas de escritura del catálogo China y Oficina con ALTER POLICY: y la de después (dealer-catalog.sql-parity.test.ts, 20261105135000) sólo suma el parámetro p_type a search_dealer_vehicles (DROP + CREATE de esa RPC INVOKER de sólo lectura) y dos índices parciales de dealer_vehicles, y la de los dos precios (dealer-catalog.sql-parity.test.ts, 20261105136000) sólo suma dos columnas a dealer_vehicles, las rellena desde dealer_price_usd y recrea el trigger de su fecha y search_dealer_vehicles: ninguna toca la papelera ni estas funciones.
    // Y 20261105137000_dealer_quita_precio_viejo.sql sólo borra dealer_vehicles.dealer_price_usd y su CHECK (ni logística ni papelera).
    // Y 20261105138000_dealer_filtros_ficha.sql sólo redefine search_dealer_vehicles (los filtros de ficha), crea dealer_filter_facets y suma índices a dealer_vehicles: INVOKER de sólo lectura (ni logística ni papelera).
    expect(files.slice(at + 1)).toEqual([
      ...PASO_5,
      AVISO_VENCIDOS,
      PAGOS_ADMIN,
      PAGOS_CONFIRMACION,
      AVISO_SIN_FECHA,
      PAPELERA_AUDITORIA,
      CERRAR_PURGA_DIRECTA,
      '20261009120000_web_revalidate_profiles.sql',
      '20261010120000_whatsapp_unificado.sql',
      '20261030120000_compra_directa_usa.sql',
      '20261030130000_tarjeta_compra_directa_usa.sql',
      '20261030140000_tarjeta_compra_directa_usa_v2.sql',
      '20261030150000_clave_origen_vehiculos.sql',
      '20261030160000_precio_publico_por_lotes.sql',
      '20261030170000_facetas_filtro_vehiculos.sql',
      '20261031120000_papelera_en_el_cotizador.sql',
      '20261031130000_mensaje_preventa_compra_dealer.sql',
      '20261031140000_transporte_dealer_tarifas.sql',
      '20261104120000_dealer_pareja.sql',
      '20261104130000_dealer_pareja_listado.sql',
      '20261104140000_contenedor_en_pies.sql',
      '20261105120000_catalogo_dealer.sql',
      '20261105130000_catalogo_bloqueo.sql',
      '20261105135000_catalogo_dealer_tipo.sql',
      '20261105136000_dealer_precio_nuevo_usado.sql',
      '20261105137000_dealer_quita_precio_viejo.sql',
      '20261105138000_dealer_filtros_ficha.sql',
      '20261105140000_bloqueo_api.sql',
      '20261105150000_bloqueo_api_lecturas.sql',
      '20261106120000_total_dealer_sin_aprox.sql',
      '20261106130000_log_action_invitaciones.sql',
      '20261106131000_alta_por_invitacion.sql',
    ])
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('la cabecera dice que no cambia nada hasta que alguien cargue una fecha, de qué depende, y trae los SELECT de solo lectura de antes y de después', () => {
    expect(migration).toMatch(
      /NO CAMBIA EL COMPORTAMIENTO DE NINGÚN VEHÍCULO hasta que alguien cargue una fecha/,
    )
    expect(migration).toMatch(/DEPENDE de 20261008100000 \(S1\)/)
    expect(migration).toMatch(/20261008140000 \(chapería como requisito\)/)
    expect(migration).toMatch(/AS vivos_con_emision,/)
    expect(migration).toMatch(/AS columna_existe,/)
    expect(migration).toMatch(
      /SELECT count\(\*\) AS con_vencimiento FROM public\.vehicle_documents WHERE expires_on IS NOT NULL;/,
    )
  })

  it('el DO aborta sin S1 ni el 3a/3b: change_vehicle_state, la Cadena y la Bandeja salen del cuerpo del 3a', () => {
    expect(code).toMatch(
      /IF to_regclass\('public\.vehicle_notes'\) IS NULL[\s\S]+?RAISE EXCEPTION/,
    )
    expect(code).toMatch(
      /to_regprocedure\('public\.set_state_requirement_threshold\(uuid,numeric,numeric\)'\) IS NULL THEN\s+RAISE EXCEPTION/,
    )
  })

  it('no hay tabla, política, clave ni GRANT de columna nuevos: la columna la cubre el GRANT de tabla de siempre', () => {
    expect(code).not.toMatch(/CREATE\s+TABLE|CREATE\s+POLICY|ALTER\s+POLICY/i)
    expect(code).not.toMatch(
      /INSERT INTO public\.(permissions|role_permissions)/,
    )
    expect(code).not.toMatch(/GRANT\s+\w+\s*\(/i)
    expect(code).not.toMatch(
      /GRANT\s+[^;]*ON\s+(TABLE\s+)?public\.vehicle_documents/i,
    )
  })

  it('cada función que crea o reemplaza repite su REVOKE a PUBLIC y a anon, estático y con la firma completa; ocho funciones, ni una más', () => {
    for (const c of CASES) {
      const quoted = c.signature.startsWith('"')
      expect(migration, c.fn).toContain(
        `REVOKE ALL ON FUNCTION ${c.signature} FROM PUBLIC;`,
      )
      expect(migration, c.fn).toContain(
        `REVOKE ALL ON FUNCTION ${c.signature} FROM ${quoted ? '"anon"' : 'anon'};`,
      )
    }
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION public.log_vehicle_document_expiry_change() FROM PUBLIC;',
    )
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION public.log_vehicle_document_expiry_change() FROM anon;',
    )
    const defined = [
      ...migration.matchAll(
        /^CREATE (?:OR REPLACE )?FUNCTION "?public"?\."?([a-z_]+)"?\(/gm,
      ),
    ].map((m) => m[1])
    expect(defined.sort()).toEqual(
      [...CASES.map((c) => c.fn), 'log_vehicle_document_expiry_change'].sort(),
    )
  })

  it('no toca el ACL de nadie: las internas de H2/H3 siguen sin EXECUTE para authenticated', () => {
    for (const fn of [
      '_vehicle_doc_requirement_counts',
      '_vehicle_doc_matching_count',
    ]) {
      expect(code).not.toMatch(
        new RegExp(
          `GRANT ALL ON FUNCTION public\\.${fn}\\([^)]*\\) TO authenticated`,
        ),
      )
    }
  })
})

describe('la columna', () => {
  it('expires_on es date, NULL, sin DEFAULT y sin backfill', () => {
    expect(code).toMatch(
      /ALTER TABLE public\.vehicle_documents\s+ADD COLUMN expires_on date,/,
    )
    expect(code).not.toMatch(/expires_on date\s+(NOT NULL|DEFAULT)/i)
    expect(code).not.toMatch(/UPDATE public\.vehicle_documents/i)
  })

  it('el CHECK: el vencimiento no es anterior a la emisión (sin una de las dos fechas, no aplica)', () => {
    expect(sqlCheckConstraint('vehicle_documents_expires_on_check')).toEqual({
      table: 'vehicle_documents',
      definition:
        'CHECK (expires_on IS NULL OR issued_at IS NULL OR expires_on >= issued_at)',
    })
  })
})

describe.each(CASES)('$fn: el cuerpo vigente de partida, más la línea', (c) => {
  const before = lines(bodyOf(textOf(c.previous), c.previousHead))
  const after = lines(bodyOf(migration, c.head))
  const diff = diffLines(before, after)

  it('no se quita ni se cambia ninguna línea', () => {
    expect(diff.removed).toEqual([])
  })

  it('se agrega la línea del vencimiento, y nada más (en la Cadena, una vez por cada cuenta)', () => {
    expect(diff.added).toEqual(new Array<string>(c.uses).fill(RULE))
  })

  it('la línea va pegada a la condición de aprobado', () => {
    after.forEach((line, i) => {
      if (line === RULE) {
        expect(after[i - 1]).toMatch(/vd\.status = 'approved'/)
      }
    })
  })

  it('el catálogo (la base de verdad) trae el cuerpo de esta migración', () => {
    expect(sqlFunction(c.fn).src.trim()).toBe(bodyOf(migration, c.head).trim())
  })
})

describe('la línea: hoy en La Paz, no en UTC', () => {
  it('usa la fecha de La Paz y nunca current_date (UTC: a las 20:00 de Bolivia ya es mañana)', () => {
    for (const c of CASES) {
      const src = sqlFunction(c.fn).src
      expect(src.split(RULE).length - 1, c.fn).toBe(c.uses)
      expect(src, c.fn).not.toMatch(/expires_on\s*>=\s*current_date/i)
    }
  })

  it('change_vehicle_state no cambia de firma ni de seguridad', () => {
    const fn = sqlFunction('change_vehicle_state')
    expect(fn.args).toBe('p_vehicle_id uuid, p_to_state_id uuid, p_note text')
    expect(fn.securityDefiner).toBe(true)
  })
})

describe('quién nombra vehicle_documents: la lista sale del catálogo y cada una está decidida', () => {
  /** Son la cuenta de aprobados vivos: llevan la línea (diseño §13.2, tabla de las que cambian). */
  const COUNTS = CASES.map((c) => c.fn)
  /** Nombran la tabla y NO son esa cuenta (diseño §13.2): no llevan la línea. */
  const NOT_THE_COUNT = [
    // «falta» = no existe ninguna fila viva; «presente» = uploaded/rejected. Un aprobado vencido no
    // genera tarea: pedir la renovación es el paso 5.
    'logistics_document_task_facts',
    // La auditoría del vencimiento (de esta migración).
    'log_vehicle_document_expiry_change',
    // Borrado, referencias, papelera, un comentario.
    '_trash_purge_one',
    'delete_document_type',
    'delete_vehicle_document',
    'enforce_vehicle_note_document_same_vehicle',
    'get_document_type_reference_counts',
    'logistics_customs_tax_status',
    'rename_document_type',
    'storage_object_refcount',
    'trash_bulk_candidates',
    // P4 (20261031120000): cuenta los documentos vivos de una raíz de la papelera para decir
    // qué vuelve al restaurarla. No mira estado ni vencimiento.
    'trash_restore_preview',
  ]
  /**
   * Paso 5 (documentos-renovacion.sql-parity.test.ts): leen la MAYOR fecha de los aprobados vivos de un
   * tipo para avisar o para redactar el pedido. No son la cuenta y no deciden ninguna fase.
   */
  const PASO_5_READERS = [
    'notify_document_expiry',
    'request_vehicle_document_renewal',
  ]
  /**
   * 20261008170000 (fuera-de-regla-vencidos.sql-parity.test.ts): cuenta los aprobados VENCIDOS —la
   * negación de la línea, atada a su texto— para que el aviso diga «venció» en vez de «falta». No es la
   * cuenta (no lleva la línea) y no decide ninguna fase.
   */
  const AVISO_READERS = ['vehicle_out_of_rule_expired_docs']

  it('son exactamente éstas: una función nueva que nombre la tabla es roja hasta que se decide', () => {
    expect(functionsMentioning('vehicle_documents')).toEqual(
      [...COUNTS, ...NOT_THE_COUNT, ...PASO_5_READERS, ...AVISO_READERS].sort(),
    )
  })

  it('las que nombran expires_on son las siete copias, la auditoría, las del paso 5 (avisos, pedido y la fecha obligatoria al aprobar) y la del aviso de vencidos: ninguna otra mira el vencimiento', () => {
    expect(functionsMentioning('expires_on')).toEqual(
      [
        ...COUNTS,
        'log_vehicle_document_expiry_change',
        ...PASO_5_READERS,
        'enforce_vehicle_document_expiry_on_approve',
        ...AVISO_READERS,
      ].sort(),
    )
  })

  it('las tareas de documentos NO cambian: su «falta» es «no hay ninguna fila», no la cuenta de aprobados', () => {
    const src = sqlFunction('logistics_document_task_facts').src
    expect(src).not.toMatch(/'approved'/)
    expect(src).not.toMatch(/expires_on/)
  })
})

describe('la auditoría y la permanencia (H2)', () => {
  it('trg_vehicle_documents_expiry_audit: AFTER UPDATE de vehicle_documents, sólo por expires_on y sólo si cambió', () => {
    expect(sqlTrigger('trg_vehicle_documents_expiry_audit')).toEqual({
      table: 'vehicle_documents',
      timing: 'AFTER',
      events: ['UPDATE'],
      execFunction: 'log_vehicle_document_expiry_change',
      enabled: true,
    })
    expect(code).toMatch(
      /CREATE TRIGGER trg_vehicle_documents_expiry_audit\s+AFTER UPDATE OF expires_on ON public\.vehicle_documents\s+FOR EACH ROW WHEN \(old\.expires_on IS DISTINCT FROM new\.expires_on\)/,
    )
  })

  it('escribe vehicle_updated sobre vehicle_documents con la fecha de antes y la de después; es DEFINER (el cliente no inserta en audit_logs)', () => {
    const fn = sqlFunction('log_vehicle_document_expiry_change')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.src).toContain(
      "values ('vehicle_updated', auth.uid(), 'vehicle_documents', new.id,",
    )
    expect(fn.src).toContain("'expires_on', old.expires_on")
    expect(fn.src).toContain("'expires_on', new.expires_on")
  })

  it('expires_on NO dispara la permanencia de vehicle_documents, igual que status: corregir un vencimiento es revisar (D12)', () => {
    const when = [
      ...esquema.matchAll(
        /CREATE TRIGGER trg_vehicle_documents_phase_keep_[ab] [^;]*?ON public\.vehicle_documents FOR EACH ROW WHEN \(([^;]*)\) EXECUTE/g,
      ),
    ].map((m) => m[1] ?? '')
    expect(when.length, 'no encontré el WHEN de vehicle_documents').toBe(2)
    for (const w of when) {
      expect(w).toMatch(/deleted_at/)
      expect(w).not.toMatch(/expires_on/)
      expect(w).not.toMatch(/status/)
    }
    // Y ninguna migración posterior al aplastado los redefine.
    for (const f of historyFiles().filter((x) => x > ESQUEMA)) {
      expect(readMigration(f).replace(/^--.*$/gm, ''), f).not.toMatch(
        /trg_vehicle_documents_phase_keep/,
      )
    }
  })
})

describe('la conducta (sonda): con todos los vencimientos en NULL, lo mismo que antes', () => {
  const probe = documentosVencidosProbe()
  const before = JSON.parse(
    readFileSync(
      path.resolve(
        import.meta.dirname,
        '../../../../test/sql-parity/documentos-vencidos.pre.json',
      ),
      'utf8',
    ),
  ) as DocumentosVencidosMismoComportamiento

  it('cada cambio de fase del seed con cada forma de documentación, H2, H3, el «cuántos quedarían», borrar y los cinco lectores: igual que antes de la migración', () => {
    expect(probe.mismoComportamiento).toEqual(before)
  })

  it('el golden no es un recorrido vacío: las cuatro transiciones del seed que piden documentos, y frena donde tiene que frenar', () => {
    expect(Object.keys(before.seedTransitions).sort()).toEqual([
      'Grua EEUU → Puerto EEUU',
      'Pendiente de resultado → Subasta ganada',
      'Subasta ganada → Cancelacion del pago',
      'Traslado EEUU-Chile → Puerto de Chile',
    ])
    const toPuerto =
      before.seedTransitions['Traslado EEUU-Chile → Puerto de Chile']!
    expect(toPuerto['completo']?.rpc).toEqual({ sqlstate: null, message: null })
    expect(toPuerto['dosAprobados']?.rpc.message).toBe(
      'Faltan documentos obligatorios para "Puerto de Chile": SAT (hay 2, máx. 1)',
    )
    expect(Object.keys(before.inside)).toHaveLength(4)
    expect(before.inbox.length).toBeGreaterThan(50)
    expect(before.tasks.length).toBeGreaterThan(0)
    expect(before.admin.length).toBeGreaterThan(0)
  })
})

describe('la conducta (sonda): un vencido no cuenta', () => {
  const v = documentosVencidosProbe().vencido as Record<string, unknown>
  const OK = { sqlstate: null, message: null }
  const MISSING = {
    sqlstate: 'P0001',
    message:
      'Faltan documentos obligatorios para "Sonda DVE destino": Sonda DVE seguro',
  }
  interface CaseResult {
    rpc: { sqlstate: string | null; message: string | null }
    listed: boolean
    docs: string[]
    agrees: boolean
    preview: { to: string; message: string | null }[]
    inbox: { next: string; blocked: boolean; missing: string[] }
    chainBlocked: number
    coverage: { expected: number; approved: number }
    admin: string[]
    tasks: { type: string; status: string | null }[]
  }
  const cases = v['cases'] as Record<string, CaseResult>
  const at = (key: string) => v[key] as Record<string, unknown>

  it('la medida de «fuera de regla»: figura ⇔ la RPC rechaza, con el mensaje byte a byte, en todos los casos', () => {
    expect(Object.keys(cases)).toHaveLength(14)
    for (const [name, c] of Object.entries(cases)) {
      expect(c.agrees, name).toBe(true)
    }
  })

  it('vence hoy: vale todo el día. Vence mañana: vale. Sin fecha: vale como siempre', () => {
    for (const name of ['vence-hoy', 'vence-manana', 'sin-fecha']) {
      expect(cases[name]!.rpc, name).toEqual(OK)
      expect(cases[name]!.listed, name).toBe(false)
    }
  })

  it('venció ayer: frena con el mensaje de siempre, byte a byte (el mismo que si faltara, sin «(vencido)»)', () => {
    expect(cases['vencio-ayer']!.rpc).toEqual(MISSING)
    expect(cases['vencio-ayer']!.rpc).toEqual(cases['ausente']!.rpc)
    expect(cases['vencio-ayer']!.rpc.message).not.toMatch(/vencid/i)
    expect(cases['vencio-ayer']!.preview).toEqual([
      { to: 'Sonda DVE destino', message: MISSING.message },
    ])
  })

  it('vencido en un requisito que sólo avisa: no frena ni figura fuera de regla', () => {
    const c = cases['vencido-solo-avisa']!
    expect(c.rpc).toEqual(OK)
    expect(c.listed).toBe(false)
    expect(c.inbox.blocked).toBe(false)
    // Lo esperado incluye los que sólo avisan: el vencido no suma como aprobado.
    expect(c.coverage).toEqual({ expected: 1, approved: 0 })
  })

  it('por revisar o rechazado con fecha: no cuentan, igual que hoy', () => {
    expect(cases['por-revisar-con-fecha']!.rpc).toEqual(MISSING)
    expect(cases['rechazado-con-fecha']!.rpc).toEqual(MISSING)
  })

  it('dos aprobados, el viejo vencido y el nuevo vigente: cuenta uno, y un requisito de un archivo pasa', () => {
    expect(cases['viejo-vencido-nuevo-vigente']!.rpc).toEqual(OK)
  })

  it('el vencido tampoco cuenta para el tope, el mínimo ni el formato', () => {
    expect(cases['dos-vigentes-un-archivo']!.rpc.message).toBe(
      'Faltan documentos obligatorios para "Sonda DVE destino": Sonda DVE seguro (hay 2, máx. 1)',
    )
    expect(cases['vencido-bajo-el-minimo']!.rpc.message).toBe(
      'Faltan documentos obligatorios para "Sonda DVE destino": Sonda DVE seguro (1 de 2)',
    )
    expect(cases['vencido-en-el-formato']!.rpc.message).toBe(
      'Faltan documentos obligatorios para "Sonda DVE destino": Sonda DVE seguro (sólo application/pdf)',
    )
  })

  it('con un dato y otro tipo: el mensaje encadena como siempre y sólo nombra el vencido', () => {
    expect(cases['dato-y-vencido']!.rpc.message).toBe(
      'Faltan documentos obligatorios para "Sonda DVE destino": Sonda DVE seguro. Faltan datos obligatorios: Naviera',
    )
    expect(cases['dos-tipos-uno-vencido']!.rpc.message).toBe(
      'Faltan documentos obligatorios para "Sonda DVE destino": Sonda DVE permiso',
    )
  })

  it('la Bandeja y la Cadena coinciden con la RPC en el vencido: no dicen «listo para avanzar» de un vehículo que la RPC frena por un vencido', () => {
    for (const name of [
      'vencio-ayer',
      'dato-y-vencido',
      'dos-tipos-uno-vencido',
      'ausente',
      'por-revisar-con-fecha',
      'rechazado-con-fecha',
    ]) {
      const c = cases[name]!
      expect(c.rpc.sqlstate, name).toBe('P0001')
      expect(c.inbox.blocked, name).toBe(true)
      expect(c.chainBlocked, name).toBe(1)
    }
    expect(cases['vencio-ayer']!.inbox.missing).toEqual(['Sonda DVE seguro'])
    for (const name of [
      'sin-fecha',
      'vence-hoy',
      'vence-manana',
      'viejo-vencido-nuevo-vigente',
    ]) {
      expect(cases[name]!.inbox.blocked, name).toBe(false)
      expect(cases[name]!.chainBlocked, name).toBe(0)
    }
  })

  it('la cobertura y el panel del admin no cuentan el vencido como aprobado', () => {
    expect(cases['vencio-ayer']!.coverage).toEqual({ expected: 1, approved: 0 })
    expect(cases['vencio-ayer']!.admin).toEqual([])
    expect(cases['vence-hoy']!.coverage).toEqual({ expected: 1, approved: 1 })
    expect(cases['vence-hoy']!.admin).toEqual(['Sonda DVE seguro'])
    expect(cases['dos-tipos-uno-vencido']!.admin).toEqual(['Sonda DVE seguro'])
  })

  it('las tareas de documentos no cambian: un aprobado vencido no es «falta» (pedir la renovación es el paso 5)', () => {
    expect(cases['vencio-ayer']!.tasks).toEqual([])
    expect(cases['ausente']!.tasks).toEqual([
      { type: 'Sonda DVE seguro', status: null },
    ])
  })

  it('vence estando adentro: no se mueve ni se rechaza nada, queda fuera de regla, y para entrar a otra fase que lo pide hay que renovarlo', () => {
    const adentro = at('adentro') as Record<string, Record<string, unknown>>
    expect(adentro['venceHoy']).toEqual({
      kept: { state: 'Sonda DVE destino', kept: ['Sonda DVE seguro'] },
      outOfRule: null,
      aLaSiguiente: OK,
    })
    expect(adentro['vencio']).toEqual({
      state: 'Sonda DVE destino',
      kept: { state: 'Sonda DVE destino', kept: [] },
      outOfRule: ['Sonda DVE seguro'],
      missing: [{ missing_fields: [], missing_docs: ['Sonda DVE seguro'] }],
      aLaSiguiente: {
        sqlstate: 'P0001',
        message:
          'Faltan documentos obligatorios para "Sonda DVE siguiente": Sonda DVE seguro',
      },
      inbox: {
        next: 'Sonda DVE siguiente',
        blocked: true,
        missing: ['Sonda DVE seguro'],
      },
      // Ya no contaba: H2 compara antes y después con la misma cuenta.
      borrarElVencido: OK,
    })
    expect(adentro['renovado']).toEqual({ outOfRule: null, aLaSiguiente: OK })
  })

  it('corregir hacia atrás: se guarda (H2 no mira la fecha), queda auditado con antes y después, y el vehículo queda fuera de regla', () => {
    expect(at('corregir')).toEqual({
      antes: null,
      haciaAtras: OK,
      despues: ['Sonda DVE seguro'],
      // El mismo valor y otra columna no auditan.
      mismoValor: OK,
      otraColumna: OK,
      auditoria: [
        {
          action: 'vehicle_updated',
          table: 'vehicle_documents',
          byOwner: true,
          keys: ['document_type_id', 'expires_on', 'vehicle_id'],
          before: 10,
          after: -5,
          sameVehicle: true,
        },
      ],
      antesDeLaEmision: {
        sqlstate: '23514',
        message:
          'new row for relation "vehicle_documents" violates check constraint "vehicle_documents_expires_on_check"',
      },
      // Sin logistics.document.write ni el alcance del vehículo: ni la cambia ni la ve (RLS de siempre).
      asesorFilas: 0,
      asesorVe: 0,
    })
  })

  it('renovación anticipada de un requisito de un archivo: dos vigentes frenan («hay 2, máx. 1») y archivar el anterior lo resuelve; adentro, archivarlo antes de aprobar el nuevo lo frena H2', () => {
    const r = at('renovar')
    expect(r['nuevoPorRevisar']).toEqual(OK)
    expect(r['aprobarElNuevo']).toEqual(OK)
    expect(r['dosVigentes']).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan documentos obligatorios para "Sonda DVE destino": Sonda DVE seguro (hay 2, máx. 1)',
    })
    expect(r['archivarElAnterior']).toEqual(OK)
    expect(r['despuesDeArchivar']).toEqual(OK)
    expect(r['adentroArchivarAntes']).toEqual({
      sqlstate: '23514',
      message: expect.stringContaining(
        'Subí el reemplazo y aprobalo antes de borrar este',
      ) as unknown as string,
    })
    expect(r['adentroAprobarElNuevo']).toEqual(OK)
    expect(r['adentroArchivarDespues']).toEqual(OK)
    expect(r['adentroQueda']).toEqual({
      state: 'Sonda DVE destino',
      kept: ['Sonda DVE seguro'],
    })
    expect(r['adentroVivos']).toBe(1)
  })

  it('el CHECK contra la emisión: antes rechaza; el mismo día, sin emisión o sin vencimiento, no', () => {
    expect(at('check')).toEqual({
      antesDeLaEmision: {
        sqlstate: '23514',
        message:
          'new row for relation "vehicle_documents" violates check constraint "vehicle_documents_expires_on_check"',
      },
      elMismoDia: OK,
      sinEmision: OK,
      sinVencimiento: OK,
    })
  })

  it('el borde: entre las 20:00 y las 24:00 de La Paz UTC ya es el día siguiente y el documento que vence ese día sigue valiendo', () => {
    expect(at('borde')).toEqual({
      '19:59': {
        laPaz: '2026-10-08',
        utc: '2026-10-08',
        venceElOchoVale: true,
      },
      '20:00': {
        laPaz: '2026-10-08',
        utc: '2026-10-09',
        venceElOchoVale: true,
      },
      '23:59': {
        laPaz: '2026-10-08',
        utc: '2026-10-09',
        venceElOchoVale: true,
      },
      '24:00': {
        laPaz: '2026-10-09',
        utc: '2026-10-09',
        venceElOchoVale: false,
      },
    })
  })

  it('el «cuántos quedarían» y la interna de H3 cuentan el vencido como faltante', () => {
    expect(at('unmet')).toEqual({
      vigente: null,
      sinFecha: null,
      vencido: 'Sonda DVE seguro',
    })
    expect(at('impact')).toEqual({ checked: 4, unmet: 2 })
  })

  it('la papelera esconde los documentos y sus fechas (la RESTRICTIVE de siempre)', () => {
    expect(at('papelera')).toEqual({ ownerVe: 0, ownerVeConFecha: 0 })
  })
})
