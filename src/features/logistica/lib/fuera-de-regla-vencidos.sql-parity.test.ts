import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  fueraDeReglaVencidosProbe,
  historyFiles,
  readMigration,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'
import type { FrvCase } from '../../../../test/sql-parity/fuera-de-regla-vencidos-probe'

/**
 * 20261008170000 (docs/DECISIONES.md, 2026-10-08): el aviso «Fuera de regla» de la ficha USA distingue
 * el documento que VENCIÓ del que FALTA. `vehicle_out_of_rule_expired_docs` le dice a la ficha cuáles de
 * los `missing_docs` de `vehicle_out_of_rule` faltan porque sus aprobados vencieron, y desde cuándo.
 *
 *  1. LA MIGRACIÓN. Aditiva, la última, un solo BEGIN … COMMIT, aborta sin el paso 5, una función con
 *     su REVOKE. No redefine `_vehicle_out_of_rule_missing`, `vehicle_out_of_rule` ni
 *     `change_vehicle_state`: el catálogo trae, de cada una, el cuerpo de su migración de antes.
 *  2. EL PREDICADO. «Vencido» es la NEGACIÓN de la línea de vigencia del paso 4, escrita una vez en la
 *     función nueva: el test la lee de las siete copias de la cuenta y exige que la función nueva diga
 *     exactamente `and not <esa expresión>`. Si alguien cambia la línea (otro huso, `current_date`), la
 *     función nueva queda roja hasta que la sigue.
 *  3. EL GATE. El de `vehicle_out_of_rule`: autenticado, no bloqueado, `can_access_vehicle_logistics`.
 *  4. LA CONDUCTA (`test/sql-parity/fuera-de-regla-vencidos-probe.ts`): caso por caso, lo que dice
 *     `vehicle_out_of_rule` y lo que dice la función nueva, y el gate medido con actores del seed.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const FILE = '20261008170000_fuera_de_regla_vencidos.sql'
const PASO_5 = '20261008161000_documentos_vencimiento_config.sql'
const UMBRAL = '20261008130000_umbral_por_requisito.sql'
const ESQUEMA = '20261007120000_esquema.sql'
const FN = 'vehicle_out_of_rule_expired_docs'
const SIGNATURE = 'public.vehicle_out_of_rule_expired_docs(p_vehicle_id uuid)'
const migration = readMigration(FILE)
const code = migration.replace(/^--.*$/gm, '')
const esquema = readFileSync(
  path.resolve(import.meta.dirname, '../../../../supabase/migrations', ESQUEMA),
  'utf8',
)

/** Las siete copias de la cuenta de aprobados vivos que llevan la línea del paso 4. */
const COUNTS = [
  'change_vehicle_state',
  '_vehicle_doc_requirement_counts',
  '_vehicle_doc_matching_count',
  'logistics_admin_operations_facts',
  'logistics_document_coverage',
  'logistics_chain_summary',
  'logistics_inbox_facts',
]

/** El cuerpo, entre `AS $$` y `$$;`, de la definición que empieza con `head`. */
function bodyOf(sql: string, head: string): string {
  const start = sql.indexOf(head)
  expect(start, `no está «${head}»`).toBeGreaterThanOrEqual(0)
  const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
  return sql.slice(bodyStart, sql.indexOf('\n$$;', start))
}

/** La línea de vigencia del paso 4, tal como la tienen las copias de la cuenta en el catálogo. */
function ruleLines(fn: string): string[] {
  return sqlFunction(fn)
    .src.split('\n')
    .map((l) => l.trim())
    .filter((l) => /expires_on/.test(l))
}

describe('la migración', () => {
  it('va después del paso 5, sólo la siguen la de pagos del admin, la de confirmar pagos, la del aviso sin fecha, la de la auditoría de la purga y la que cierra la purga directa, y es un solo BEGIN … COMMIT, sin EXECUTE format', () => {
    const files = historyFiles()
    // La de pagos del admin (vehiculos/lib/payments-admin.sql-parity.test.ts) sólo toca políticas de
    // vehicle_payments y la de confirmar pagos (payments-confirmation.sql-parity.test.ts) sólo agrega un trigger sobre
    // esa tabla: ninguna redefine la función de ésta.
    // La del aviso sin fecha (aviso-vencimientos-sin-fecha.sql-parity.test.ts) sólo redefine
    // notify_document_expiry, que esta migración no toca, y la de la auditoría de la purga
    // (papelera-auditoria-notas.sql-parity.test.ts) sólo redefine _trash_purge_one, y la última
    // (cerrar-purga-directa.sql-parity.test.ts) sólo cierra el EXECUTE de tres funciones.
    // Y 20261009120000_web_revalidate_profiles.sql (trigger de profiles), 20261010120000_whatsapp_unificado.sql (sólo datos)
    // y 20261030120000_compra_directa_usa.sql (quotes, fórmulas y presentación de Compra directa USA; nada de logística ni papelera) y 20261030130000_tarjeta_compra_directa_usa.sql (su plantilla de tarjeta) y 20261030140000_tarjeta_compra_directa_usa_v2.sql (su v2: sólo filas de quote_card_template_versions) y 20261030150000_clave_origen_vehiculos.sql (la clave de origen de vehicles: columna, trigger e índice; no toca la papelera ni la logística) y 20261030160000_precio_publico_por_lotes.sql (apply_vehicle_public_prices y los índices parciales por id: escribe sólo las seis columnas del precio público de filas vivas) y 20261030170000_facetas_filtro_vehiculos.sql (vehicle_filter_facets, INVOKER, y tres índices parciales de vehicles: sólo lee valores distintos de filas vivas) y 20261031120000_papelera_en_el_cotizador.sql (P4: vehicle_trash_lookup, DEFINER de sólo lectura, dos índices parciales de vehicles y trash_restore_preview redefinida —sólo lectura: el listado repetido bloquea y dice qué vuelve—; no toca la purga, la auditoría ni la logística) y 20261031130000_mensaje_preventa_compra_dealer.sql (convert_quote_to_sale con un solo mensaje cambiado: no toca la papelera ni la logística) y 20261031140000_transporte_dealer_tarifas.sql (agrega price_20/price_40 a transport_rates y la ruta dealer; no toca la papelera ni la logística) y 20261104120000_dealer_pareja.sql (la pareja 20/40 de Compra dealer USA: dos columnas de quotes, su chequeo diferido y la RPC; redefine quotes_set_updated_at —que sigue nombrando las tres columnas de la papelera—, delete_quote y set_quote_status; no toca la purga, la auditoría ni la logística) y 20261104130000_dealer_pareja_listado.sql (el índice del orden de /cotizaciones sobre quotes y un REVOKE de la función de trigger de la pareja; no toca la purga, la auditoría ni la logística) y 20261104140000_contenedor_en_pies.sql (el contenedor dealer en «pies»: reemplaza texto en filas de quote_card_template_versions y quote_formula_versions y redefine delete_quote con dos mensajes cambiados; no toca la purga, la auditoría ni la logística) cierran la lista.
    expect(files.at(-17)).toBe('20261008220000_cerrar_purga_directa.sql')
    expect(files.at(-18)).toBe('20261008210000_papelera_auditoria_notas.sql')
    expect(files.at(-19)).toBe(
      '20261008200000_aviso_vencimientos_sin_fecha.sql',
    )
    expect(files.at(-20)).toBe('20261008190000_pagos_confirmacion.sql')
    expect(files.at(-21)).toBe('20261008180000_pagos_admin.sql')
    expect(files.at(-22)).toBe(FILE)
    expect(files.at(-23)).toBe(PASO_5)
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('el DO aborta sin el paso 4 o sin el paso 5 (20261008161000)', () => {
    expect(code).toMatch(
      /column_name = 'expires_on'\) THEN\s+RAISE EXCEPTION 'Falta 20261008150000/,
    )
    expect(code).toMatch(
      /to_regprocedure\('public\.request_vehicle_document_renewal\(uuid,uuid,uuid,text\)'\) IS NULL THEN\s+RAISE EXCEPTION 'Falta 20261008161000/,
    )
  })

  it('la cabecera dice que es aditiva y trae los SELECT de solo lectura de antes y de después', () => {
    expect(migration).toMatch(/ADITIVA: no redefine nada\./)
    expect(migration).toMatch(/AS funcion_existe;/)
    expect(migration).toMatch(/AS anon_ejecuta;/)
  })

  it('crea UNA función, sin tabla, política, clave ni GRANT de columna; con su REVOKE a PUBLIC y a anon, estático y con la firma completa', () => {
    const defined = [
      ...code.matchAll(
        /CREATE (?:OR REPLACE )?FUNCTION\s+"?public"?\."?(\w+)/g,
      ),
    ].map((m) => m[1])
    expect(defined).toEqual([FN])
    expect(code).not.toMatch(/CREATE\s+OR\s+REPLACE/i)
    expect(code).not.toMatch(
      /CREATE\s+TABLE|CREATE\s+POLICY|ALTER\s+POLICY|CREATE\s+TRIGGER/i,
    )
    expect(code).not.toMatch(
      /INSERT INTO public\.(permissions|role_permissions)/i,
    )
    expect(code).not.toMatch(/GRANT\s+\w+\s*\(/i)
    expect(migration).toContain(
      `REVOKE ALL ON FUNCTION ${SIGNATURE} FROM PUBLIC;`,
    )
    expect(migration).toContain(
      `REVOKE ALL ON FUNCTION ${SIGNATURE} FROM anon;`,
    )
    expect(migration).toContain(
      `GRANT ALL ON FUNCTION ${SIGNATURE} TO authenticated;`,
    )
  })

  it('no toca _vehicle_out_of_rule_missing, vehicle_out_of_rule ni change_vehicle_state: el catálogo trae el cuerpo de su migración de antes', () => {
    for (const fn of [
      '_vehicle_out_of_rule_missing',
      'vehicle_out_of_rule',
      'change_vehicle_state',
    ]) {
      expect(code, fn).not.toMatch(
        new RegExp(`FUNCTION\\s+"?public"?\\."?${fn}"?\\(`),
      )
    }
    expect(sqlFunction('_vehicle_out_of_rule_missing').src.trim()).toBe(
      bodyOf(
        readMigration(UMBRAL),
        'CREATE OR REPLACE FUNCTION public._vehicle_out_of_rule_missing(',
      ).trim(),
    )
    expect(sqlFunction('vehicle_out_of_rule').src.trim()).toBe(
      bodyOf(esquema, 'CREATE FUNCTION public.vehicle_out_of_rule(').trim(),
    )
  })
})

describe('el predicado: la negación de la línea del paso 4, una sola vez', () => {
  const [rule] = ruleLines('_vehicle_doc_matching_count')
  const expression = rule!.replace(/^and /, '')
  const src = sqlFunction(FN).src

  it('las siete copias de la cuenta traen la misma línea (es la que se niega)', () => {
    expect(rule).toBe(
      "and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)",
    )
    for (const fn of COUNTS) {
      const own = ruleLines(fn)
      expect(own.length, fn).toBeGreaterThan(0)
      for (const line of own) {
        expect(line, fn).toBe(rule)
      }
    }
  })

  it('la función nueva dice exactamente «and not <la expresión de la línea>», una vez', () => {
    expect(src.split(`and not ${expression}`).length - 1).toBe(1)
  })

  it('no mira el vencimiento de ninguna otra forma: la negación y la mayor fecha, nada más (ni current_date)', () => {
    const lines = src
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /expires_on/.test(l))
    expect(lines).toEqual([
      'select count(vd.id) as n_expired, max(vd.expires_on) as last_expired',
      `and not ${expression}`,
    ])
    expect(src).not.toMatch(/current_date/i)
  })

  it('cuenta sobre la misma cuenta de «fuera de regla» y redacta con la misma etiqueta que missing_docs', () => {
    expect(src).toContain(
      'cross join lateral public._vehicle_doc_requirement_counts(v.vid, v.sid) dc',
    )
    expect(src).toContain(
      'public._doc_requirement_shortfall(c.doc_name, c.n_matching, c.min_files, c.max_files, c.allowed_mime_types)',
    )
    expect(sqlFunction('_vehicle_out_of_rule_missing').src).toContain(
      'public._doc_requirement_shortfall(dc.doc_name, dc.n_matching, dc.min_files, dc.max_files, dc.allowed_mime_types)',
    )
    // «Venció» = falta por el mínimo y con los vencidos lo alcanzaría.
    expect(src).toMatch(
      /where c\.n_matching < c\.min_files\s+and c\.n_matching \+ c\.n_expired >= c\.min_files/,
    )
  })
})

describe('el gate: el de vehicle_out_of_rule', () => {
  const fn = sqlFunction(FN)

  it('SECURITY DEFINER con search_path=public, autenticado y no bloqueado', () => {
    expect(fn.args).toBe('p_vehicle_id uuid')
    expect(fn.securityDefiner).toBe(true)
    expect(fn.config).toEqual(['search_path=public'])
    expect(fn.src).toContain('perform public.assert_authenticated();')
    expect(fn.src).toContain('perform public.assert_not_blocked();')
  })

  it('sólo un vehículo vivo, en una fase no final y a su alcance (can_access_vehicle_logistics, como vehicle_out_of_rule)', () => {
    expect(fn.src).toContain('and v.deleted_at is null')
    expect(fn.src).toContain('and not s.is_final')
    expect(fn.src).toContain('and public.can_access_vehicle_logistics(v.id)')
    expect(sqlFunction('vehicle_out_of_rule').src).toContain(
      'and public.can_access_vehicle_logistics(v.id)',
    )
  })
})

describe('la conducta (sonda)', () => {
  const probe = fueraDeReglaVencidosProbe()
  const c = (name: string): FrvCase => {
    const found = probe.cases[name]
    expect(found, name).toBeDefined()
    return found!
  }
  const SEGURO = 'Sonda FRV seguro'

  it('el ACL: authenticated y service_role la ejecutan, anon no; es DEFINER', () => {
    expect(probe.acl).toEqual({
      anon: false,
      authenticated: true,
      serviceRole: true,
      definer: true,
    })
  })

  it('en todos los casos, cada «venció» es una etiqueta de missing_docs: la pantalla las cruza', () => {
    expect(Object.keys(probe.cases)).toHaveLength(17)
    for (const [name, one] of Object.entries(probe.cases)) {
      expect(one.crossable, name).toBe(true)
    }
  })

  it('faltante puro: falta, y no venció', () => {
    expect(c('faltante')).toEqual({
      missingDocs: [SEGURO],
      expired: [],
      crossable: true,
    })
  })

  it('vencido puro: la base sigue diciendo la misma etiqueta, y la función nueva dice que venció ayer', () => {
    expect(c('vencido')).toEqual({
      missingDocs: [SEGURO],
      expired: [{ missingDoc: SEGURO, docName: SEGURO, expiredOn: -1 }],
      crossable: true,
    })
  })

  it('vence hoy (día D): todavía vale; ni falta ni venció', () => {
    expect(c('venceHoy')).toEqual({
      missingDocs: null,
      expired: [],
      crossable: true,
    })
  })

  it('dos vencidos: la fecha es la más reciente', () => {
    expect(c('dosVencidos').expired).toEqual([
      { missingDoc: SEGURO, docName: SEGURO, expiredOn: -2 },
    ])
  })

  it('vencido + uno vigente que igual no alcanza el mínimo: venció, con la etiqueta de la base («1 de 2»)', () => {
    expect(c('vencidoMasVigenteBajoElMinimo')).toEqual({
      missingDocs: [`${SEGURO} (1 de 2)`],
      expired: [
        { missingDoc: `${SEGURO} (1 de 2)`, docName: SEGURO, expiredOn: -3 },
      ],
      crossable: true,
    })
  })

  it('vencido con otro caso de cantidad: manda el detalle de la base y no se dice «venció»', () => {
    expect(c('vencidoYSobrantes')).toMatchObject({
      missingDocs: [`${SEGURO} (hay 2, máx. 1)`],
      expired: [],
    })
    expect(c('vencidoMinimoInalcanzable')).toMatchObject({
      missingDocs: [`${SEGURO} (1 de 3)`],
      expired: [],
    })
    expect(c('vencidoEnOtroFormato')).toMatchObject({
      missingDocs: [`${SEGURO} (sólo application/pdf)`],
      expired: [],
    })
  })

  it('un aprobado sin fecha de un tipo que vence sigue contando y no se dice vencido', () => {
    expect(c('sinFechaTipoQueVence')).toEqual({
      missingDocs: null,
      expired: [],
      crossable: true,
    })
  })

  it('un tipo que no vence, sin fecha, nunca dice «venció»: cumple, o falta', () => {
    expect(c('tipoQueNoVence')).toMatchObject({
      missingDocs: null,
      expired: [],
    })
    expect(c('tipoQueNoVenceFaltante')).toMatchObject({
      missingDocs: ['Sonda FRV permiso'],
      expired: [],
    })
  })

  it('la fecha es opcional en cualquier documento (paso 4): si un tipo que no vence tiene un aprobado con fecha pasada, la regla ya no lo cuenta, y se dice que venció (no «falta»)', () => {
    expect(c('tipoQueNoVenceConFechaPasada').expired).toEqual([
      {
        missingDoc: 'Sonda FRV permiso',
        docName: 'Sonda FRV permiso',
        expiredOn: -1,
      },
    ])
  })

  it('archivado, por revisar o rechazado: no son aprobados vivos; es «falta»', () => {
    for (const name of ['vencidoArchivado', 'porRevisarVencido']) {
      expect(c(name), name).toMatchObject({
        missingDocs: [SEGURO],
        expired: [],
      })
    }
  })

  it('dos requisitos, uno vencido y otro faltante: cada etiqueta con lo suyo', () => {
    expect(c('unoVencidoOtroFaltante')).toEqual({
      missingDocs: ['Sonda FRV póliza', SEGURO],
      expired: [{ missingDoc: SEGURO, docName: SEGURO, expiredOn: -4 }],
      crossable: true,
    })
  })

  it('«Pedir la renovación» vence igual', () => {
    expect(c('vencidoDePedir').expired).toEqual([
      {
        missingDoc: 'Sonda FRV póliza',
        docName: 'Sonda FRV póliza',
        expiredOn: -1,
      },
    ])
  })

  it('un requisito que sólo avisa no es «fuera de regla» y no se nombra', () => {
    expect(c('vencidoNoBloqueante')).toMatchObject({
      missingDocs: null,
      expired: [],
    })
  })

  it('el gate: sin acceso, vacío (como vehicle_out_of_rule); bloqueado y anon, 42501; papelera, sin fase, fase final o inexistente, vacío', () => {
    expect(probe.gates).toEqual({
      owner: 1,
      sinAcceso: { expired: 0, outOfRule: 0 },
      bloqueado: {
        sqlstate: '42501',
        message: 'Tu cuenta está bloqueada. Contacta al administrador.',
      },
      anon: {
        sqlstate: '42501',
        message:
          'permission denied for function vehicle_out_of_rule_expired_docs',
      },
      papelera: 0,
      sinFase: 0,
      faseFinal: 0,
      inexistente: 0,
    })
  })
})
