import { describe, expect, it } from 'vitest'

import {
  avisoVencimientosSinFechaProbe,
  historyFiles,
  readMigration,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * 20261008200000 (docs/DECISIONES.md, 2026-10-08): el aviso de vencimiento (`notify_document_expiry`,
 * paso 5) NO se dispara si un aprobado vivo SIN fecha cubre el tipo. Para la regla de cumplimiento del
 * paso 4 un aprobado sin fecha nunca venció; el aviso lo ignoraba y mandaba un «vence el…» falso.
 *
 *  1. LA MIGRACIÓN. Aditiva, la última del orden, un solo BEGIN … COMMIT, aborta sin el paso 5 ni la
 *     anterior, una función con su REVOKE y SIN reprogramar el job.
 *  2. EL DIFF. El cuerpo es el de 20261008161000 más UNA cláusula (`having bool_and(...)`), pegada al
 *     `group by` del CTE `expiring`; los comentarios aparte (el que decía «no suma» se reescribe).
 *  3. LA CONDUCTA (`test/sql-parity/aviso-vencimientos-sin-fecha-probe.ts`): caso por caso, con el paso
 *     del tiempo simulado. Las demás sondas del aviso están en documentos-renovacion.sql-parity.test.ts
 *     y siguen iguales.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const FILE = '20261008200000_aviso_vencimientos_sin_fecha.sql'
const ANTERIOR = '20261008190000_pagos_confirmacion.sql'
/** Las que la siguen: la de la auditoría de la purga sólo redefine _trash_purge_one (papelera-auditoria-notas.sql-parity.test.ts) y la última sólo cierra EXECUTE (cerrar-purga-directa.sql-parity.test.ts). */
const SIGUIENTE = '20261008210000_papelera_auditoria_notas.sql'
const ULTIMA = '20261008220000_cerrar_purga_directa.sql'
const PASO_5 = '20261008161000_documentos_vencimiento_config.sql'
const FN = 'notify_document_expiry'
const SIGNATURE = 'public.notify_document_expiry()'
const CLAUSE = 'having bool_and(vd.expires_on is not null)'
const HEAD_PASO_5 = 'CREATE FUNCTION public.notify_document_expiry()'
const HEAD = 'CREATE OR REPLACE FUNCTION public.notify_document_expiry()'

const migration = readMigration(FILE)
const paso5 = readMigration(PASO_5)
const code = migration.replace(/^--.*$/gm, '')
const probe = avisoVencimientosSinFechaProbe()

/** El cuerpo, entre `AS $$` y `$$;`, de la definición que empieza con `head`. */
function bodyOf(sql: string, head: string): string {
  const start = sql.indexOf(head)
  expect(start, `no está «${head}»`).toBeGreaterThanOrEqual(0)
  expect(sql.indexOf(head, start + 1), `«${head}» está dos veces`).toBe(-1)
  const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
  return sql.slice(bodyStart, sql.indexOf('\n$$;', start))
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
  it('va después de la de confirmar pagos, sólo la siguen la de la auditoría de la purga y la que cierra la purga directa, y es un solo BEGIN … COMMIT, sin EXECUTE format', () => {
    const files = historyFiles()
    // Y 20261009120000_web_revalidate_profiles.sql (trigger de profiles), 20261010120000_whatsapp_unificado.sql (sólo datos)
    // y 20261030120000_compra_directa_usa.sql (quotes, fórmulas y presentación de Compra directa USA; nada de logística ni papelera) y 20261030130000_tarjeta_compra_directa_usa.sql (su plantilla de tarjeta) y 20261030140000_tarjeta_compra_directa_usa_v2.sql (su v2: sólo filas de quote_card_template_versions) y 20261030150000_clave_origen_vehiculos.sql (la clave de origen de vehicles: columna, trigger e índice; no toca la papelera ni la logística) y 20261030160000_precio_publico_por_lotes.sql (apply_vehicle_public_prices y los índices parciales por id: escribe sólo las seis columnas del precio público de filas vivas) y 20261030170000_facetas_filtro_vehiculos.sql (vehicle_filter_facets, INVOKER, y tres índices parciales de vehicles: sólo lee valores distintos de filas vivas) y 20261031120000_papelera_en_el_cotizador.sql (P4: vehicle_trash_lookup, DEFINER de sólo lectura, dos índices parciales de vehicles y trash_restore_preview redefinida —sólo lectura: el listado repetido bloquea y dice qué vuelve—; no toca la purga, la auditoría ni la logística) y 20261031130000_mensaje_preventa_compra_dealer.sql (convert_quote_to_sale con un solo mensaje cambiado: no toca la papelera ni la logística) y 20261031140000_transporte_dealer_tarifas.sql (agrega price_20/price_40 a transport_rates y la ruta dealer; no toca la papelera ni la logística) y 20261104120000_dealer_pareja.sql (la pareja 20/40 de Compra dealer USA: dos columnas de quotes, su chequeo diferido y la RPC; redefine quotes_set_updated_at —que sigue nombrando las tres columnas de la papelera—, delete_quote y set_quote_status; no toca la purga, la auditoría ni la logística) y 20261104130000_dealer_pareja_listado.sql (el índice del orden de /cotizaciones sobre quotes y un REVOKE de la función de trigger de la pareja; no toca la purga, la auditoría ni la logística) y 20261104140000_contenedor_en_pies.sql (el contenedor dealer en «pies»: reemplaza texto en filas de quote_card_template_versions y quote_formula_versions y redefine delete_quote con dos mensajes cambiados; no toca la purga, la auditoría ni la logística) cierran la lista.
    expect(files.at(-21)).toBe(ULTIMA)
    expect(files.at(-22)).toBe(SIGUIENTE)
    expect(files.at(-23)).toBe(FILE)
    expect(files.at(-24)).toBe(ANTERIOR)
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('el DO aborta sin el paso 5 (la función que reemplaza) o sin la anterior del orden (20261008190000)', () => {
    expect(code).toMatch(
      /IF to_regprocedure\('public\.notify_document_expiry\(\)'\) IS NULL THEN\s+RAISE EXCEPTION 'Falta 20261008161000/,
    )
    expect(code).toMatch(
      /IF to_regprocedure\('public\.stamp_vehicle_payment_confirmation\(\)'\) IS NULL THEN\s+RAISE EXCEPTION 'Falta 20261008190000/,
    )
  })

  it('la cabecera trae el problema, el arreglo, de qué depende y los SELECT de solo lectura de antes y de después', () => {
    expect(migration).toMatch(/UN APROBADO SIN\s*\n--\s*FECHA CUBRE EL TIPO/)
    expect(migration).toMatch(/DEPENDE de 20261008161000/)
    expect(migration).toMatch(/AS funcion_existe,/)
    expect(migration).toMatch(/AS sin_having,/)
    expect(migration).toMatch(/AS avisos_falsos_hoy;/)
    expect(migration).toMatch(/AS con_having,/)
    expect(migration).toMatch(/AS cron;/)
  })

  it('reemplaza UNA función (CREATE OR REPLACE) y nada más: sin tabla, política, trigger ni GRANT de columna', () => {
    const defined = [
      ...code.matchAll(
        /CREATE (?:OR REPLACE )?FUNCTION\s+"?public"?\."?(\w+)/g,
      ),
    ].map((m) => m[1])
    expect(defined).toEqual([FN])
    expect(code).toMatch(
      /CREATE OR REPLACE FUNCTION public\.notify_document_expiry\(\)/,
    )
    expect(code).not.toMatch(/CREATE\s+(TABLE|POLICY|TRIGGER|TYPE)/i)
    expect(code).not.toMatch(/ALTER\s+TABLE/i)
    expect(code).not.toMatch(/GRANT\s+[^;]*ON\s+TABLE\b/i)
  })

  it('NO reprograma el job de pg_cron', () => {
    expect(code).not.toMatch(/cron\./i)
    // El job sigue como lo dejó el paso 5 (lo mide documentos-renovacion.sql-parity.test.ts contra la base).
    expect(paso5).toContain(
      "SELECT cron.schedule('logistics-document-expiry', '50 12 * * *', $$SELECT public.notify_document_expiry();$$);",
    )
  })

  it('repite el REVOKE a PUBLIC, anon y authenticated, estático y con la firma completa, y el GRANT a service_role', () => {
    for (const role of ['PUBLIC', 'anon', 'authenticated']) {
      expect(migration).toContain(
        `REVOKE ALL ON FUNCTION ${SIGNATURE} FROM ${role};`,
      )
    }
    expect(migration).toContain(
      `GRANT ALL ON FUNCTION ${SIGNATURE} TO service_role;`,
    )
    expect(code).not.toMatch(
      /GRANT\s+[^;]*ON\s+FUNCTION[^;]*\bTO\s+(anon|authenticated|public)\b/i,
    )
  })

  it('es SECURITY DEFINER con search_path=public, como antes', () => {
    const fn = sqlFunction(FN)
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toEqual(['search_path=public'])
    expect(migration).toMatch(
      /LANGUAGE plpgsql SECURITY DEFINER\s+SET search_path TO 'public'/,
    )
  })
})

describe('el diff contra el cuerpo del paso 5 (20261008161000)', () => {
  const before = codeLines(bodyOf(paso5, HEAD_PASO_5))
  const afterText = bodyOf(migration, HEAD)
  const after = codeLines(afterText)
  const diff = diffLines(before, after)

  it('no se quita ni se cambia ninguna línea de código', () => {
    expect(diff.removed).toEqual([])
  })

  it('se agrega UNA cláusula, y nada más', () => {
    expect(diff.added).toEqual([CLAUSE])
  })

  it('la cláusula va pegada al group by del CTE expiring, antes de cerrarlo', () => {
    const at = after.indexOf(CLAUSE)
    expect(after[at - 1]).toBe(
      'group by v.id, v.name, v.created_by, dt.id, dt.name, dt.expiry_mode, dt.expiry_warn_days',
    )
    expect(after[at + 1]).toBe('),')
  })

  it('el comentario que decía «no suma» ya no lo dice: explica que el sin fecha cubre el tipo', () => {
    expect(bodyOf(paso5, HEAD_PASO_5)).toContain(
      'Un aprobado sin fecha no tiene cuándo vencer: no suma.',
    )
    expect(afterText).not.toContain('no suma.')
    expect(afterText).toContain('cubre el tipo')
  })

  it('el catálogo (la base de verdad) trae el cuerpo de esta migración, no el del paso 5', () => {
    expect(sqlFunction(FN).src.trim()).toBe(afterText.trim())
    expect(sqlFunction(FN).src).toContain(CLAUSE)
  })

  it('las fechas siguen siendo de La Paz, nunca current_date', () => {
    const src = sqlFunction(FN).src
    expect(src).toContain("(now() at time zone 'America/La_Paz')::date")
    expect(src.replace(/--.*$/gm, '')).not.toMatch(/current_date/i)
  })
})

describe('la conducta (sonda): un aprobado sin fecha cubre el tipo', () => {
  it('sólo aprobados con fecha, uno por vencer: avisa igual que antes (y con el texto de siempre)', () => {
    expect(probe.perCase['onlyDated']).toBe(1)
    expect(probe.bodies['onlyDated']).toBe(
      'El vehículo "SondaSfd onlyDated": «SondaSfd Seguro» vence el {hoy+10} (en 10 días).',
    )
  })

  it('un aprobado con fecha por vencer + uno viejo aprobado sin fecha, mismo tipo y vehículo: NO avisa (el cambio)', () => {
    expect(probe.perCase['covered']).toBe(0)
  })

  it('cubierto, no avisa en NINGUNA etapa: ni al entrar en la ventana, ni el día que vence, ni el siguiente', () => {
    expect(probe.coveredOverTime).toEqual({
      dia0: 0,
      diaQueVence: 0,
      diaSiguiente: 0,
      dosDiasDespues: 0,
    })
  })

  it('sin fecha en un tipo y con fecha por vencer en OTRO: avisa sólo el otro', () => {
    expect(probe.perCase['otherType']).toBe(1)
    expect(probe.bodies['otherType']).toBe(
      'El vehículo "SondaSfd otherType": «SondaSfd Poliza» vence el {hoy+10} (en 10 días).',
    )
  })

  it('el sin fecha archivado (deleted_at) o no aprobado (uploaded, rejected, pending) NO cubre: avisa', () => {
    for (const k of [
      'deletedUndated',
      'uploadedUndated',
      'rejectedUndated',
      'pendingUndated',
    ]) {
      expect(probe.perCase[k], k).toBe(1)
    }
    expect(probe.bodies['deletedUndated']).toBe(
      'El vehículo "SondaSfd deletedUndated": «SondaSfd Seguro» vence el {hoy+10} (en 10 días).',
    )
  })

  it('un tipo que no vence (expiry_mode nulo) jamás avisa, con o sin aprobado sin fecha', () => {
    expect(probe.perCase['plainDatedOnly']).toBe(0)
    expect(probe.perCase['plainType']).toBe(0)
    expect(probe.typeThatDoesNotExpire).toEqual({ conFecha: 0, conSinFecha: 0 })
  })

  it('aprobar después un documento con fecha propia al lado del sin fecha no avisa (cubierto), ni por INSERT ni por UPDATE de status', () => {
    expect(probe.approveLater).toEqual({
      soloElSinFecha: 0,
      conAprobadoConFecha: 0,
      conSubidoYAprobado: 0,
    })
    expect(probe.perCase['laterApprove']).toBe(0)
  })

  it('el sin fecha cubre mientras vive: al archivarlo el aviso pasa de callar a llegar', () => {
    expect(probe.archiveLater).toEqual({ cubierto: 0, archivado: 1 })
  })

  it('la segunda corrida del mismo día no duplica ningún aviso', () => {
    expect(probe.secondRun).toEqual(probe.perCase)
  })
})
