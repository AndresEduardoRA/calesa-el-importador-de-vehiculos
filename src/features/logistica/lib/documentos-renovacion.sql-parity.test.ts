import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  documentosRenovacionProbe,
  documentosVencidosProbe,
  historyFiles,
  readMigration,
  sqlCheckConstraint,
  sqlFunction,
  sqlTrigger,
} from '../../../../test/sql-parity/catalog'
import type { DocumentosVencidosMismoComportamiento } from '../../../../test/sql-parity/documentos-vencidos-probe'
import { isNotificationVisible } from '@/features/notificaciones/lib/notification-visibility'
import { refHref } from '@/features/notificaciones/lib/notification-href'
import { notificationTypeLabel } from '@/lib/utils'
import type { NotificationType } from '@/types/database'

/**
 * Paso 5 de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §4.3,
 * §4.4 y §14; docs/DECISIONES.md, 2026-10-08): QUÉ DOCUMENTOS VENCEN, AVISOS Y PEDIR LA RENOVACIÓN.
 *
 *  1. LAS MIGRACIONES. La del enum va sola (sólo ADD VALUE) y antes; la de la configuración es un solo
 *     BEGIN … COMMIT, aborta sin sus dependencias, cada función lleva su REVOKE y no redefine
 *     change_vehicle_state ni las cuentas del paso 4.
 *  2. EL CATÁLOGO. Las columnas y sus CHECK, el trigger de la fecha obligatoria, quién es DEFINER, y que
 *     las fechas son de La Paz (nunca current_date).
 *  3. LA CONDUCTA (`test/sql-parity/documentos-renovacion-probe.ts`): configurar un tipo (PT409, 42501,
 *     auditoría), aprobar sin fecha, los avisos con el paso del tiempo simulado (etapas, destinatarios por
 *     clave y alcance, fase final, papelera, anti-spam), pedir la renovación (destinatario, tipo, nota en
 *     el bloc con su autor, sin duplicar) y el «cuántos quedarían».
 *  4. NADA CAMBIA hasta que el dueño marque un tipo: la mitad «mismo comportamiento» de la sonda del paso
 *     4, corrida sobre la base CON esta migración, sigue igual a su golden de antes del paso 4.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const ENUM_FILE = '20261008160000_notification_type_vencimientos.sql'
const FILE = '20261008161000_documentos_vencimiento_config.sql'
const PASO_4 = '20261008150000_documentos_vencidos.sql'
const enumMigration = readMigration(ENUM_FILE)
const migration = readMigration(FILE)
const code = migration.replace(/^--.*$/gm, '')
const probe = documentosRenovacionProbe()
const OK = { sqlstate: null, message: null }

/** Cada función que crea la migración, con su firma completa (la del REVOKE). */
const FUNCTIONS = [
  {
    fn: 'set_document_type_expiry',
    signature:
      'public.set_document_type_expiry(p_id uuid, p_mode text, p_validity_days integer, p_warn_days integer, p_expected_updated_at timestamp with time zone)',
    definer: true,
    authenticated: true,
  },
  {
    fn: 'enforce_vehicle_document_expiry_on_approve',
    signature: 'public.enforce_vehicle_document_expiry_on_approve()',
    definer: false,
    authenticated: null,
  },
  {
    fn: 'notify_document_expiry',
    signature: 'public.notify_document_expiry()',
    definer: true,
    authenticated: false,
  },
  {
    fn: '_document_renewal_recipient_ok',
    signature:
      'public._document_renewal_recipient_ok(p_user_id uuid, p_vehicle_id uuid)',
    definer: false,
    authenticated: false,
  },
  {
    fn: 'vehicle_document_renewal_recipients',
    signature: 'public.vehicle_document_renewal_recipients(p_vehicle_id uuid)',
    definer: true,
    authenticated: true,
  },
  {
    fn: 'request_vehicle_document_renewal',
    signature:
      'public.request_vehicle_document_renewal(p_vehicle_id uuid, p_document_type_id uuid, p_recipient_id uuid, p_note text)',
    definer: true,
    authenticated: true,
  },
] as const

describe('las migraciones', () => {
  it('el enum va solo, antes, y sólo con ADD VALUE IF NOT EXISTS de los dos valores', () => {
    const files = historyFiles()
    const at = files.indexOf(ENUM_FILE)
    expect(files.slice(at - 1, at + 2)).toEqual([PASO_4, ENUM_FILE, FILE])
    // Después sólo van la del aviso de vencidos (fuera-de-regla-vencidos.sql-parity.test.ts), aditiva,
    // la de pagos del admin (vehiculos/lib/payments-admin.sql-parity.test.ts), sólo políticas, y la de
    // confirmar pagos (vehiculos/lib/payments-confirmation.sql-parity.test.ts), sólo un trigger de vehicle_payments,
    // y la del aviso sin fecha (aviso-vencimientos-sin-fecha.sql-parity.test.ts) redefine notify_document_expiry con UNA
    // cláusula más, (papelera-auditoria-notas.sql-parity.test.ts) sólo suma dos conteos a _trash_purge_one y la última
    // (cerrar-purga-directa.sql-parity.test.ts) sólo cierra el EXECUTE de tres funciones, y la última (catalogo-dealer.sql-parity.test.ts, 20261105120000) sólo agrega las tablas del catálogo dealer, su bucket, una columna de quotes y la RPC de la lista, y la de después (catalog-blocked.sql-parity.test.ts, 20261105130000) sólo suma el bloqueo a las políticas de escritura del catálogo China y Oficina con ALTER POLICY: y la de después (dealer-catalog.sql-parity.test.ts, 20261105135000) sólo suma el parámetro p_type a search_dealer_vehicles (DROP + CREATE de esa RPC INVOKER de sólo lectura) y dos índices parciales de dealer_vehicles, y la de los dos precios (dealer-catalog.sql-parity.test.ts, 20261105136000) sólo suma dos columnas a dealer_vehicles, las rellena desde dealer_price_usd y recrea el trigger de su fecha y search_dealer_vehicles: ninguna toca la papelera ni estas funciones.
    // Y 20261105137000_dealer_quita_precio_viejo.sql sólo borra dealer_vehicles.dealer_price_usd y su CHECK (ni logística ni papelera).
    // Y 20261105138000_dealer_filtros_ficha.sql sólo redefine search_dealer_vehicles (los filtros de ficha), crea dealer_filter_facets y suma índices a dealer_vehicles: INVOKER de sólo lectura (ni logística ni papelera).
    expect(files.slice(at + 2)).toEqual([
      '20261008170000_fuera_de_regla_vencidos.sql',
      '20261008180000_pagos_admin.sql',
      '20261008190000_pagos_confirmacion.sql',
      '20261008200000_aviso_vencimientos_sin_fecha.sql',
      '20261008210000_papelera_auditoria_notas.sql',
      '20261008220000_cerrar_purga_directa.sql',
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
    const statements = enumMigration
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '' && !l.startsWith('--'))
    expect(statements).toEqual([
      "ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'document_expiring';",
      "ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'document_renewal_requested';",
    ])
  })

  it('la de la configuración es un solo BEGIN … COMMIT, sin EXECUTE format', () => {
    expect(migration.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(migration.match(/^COMMIT;$/gm)).toHaveLength(1)
    expect(code).not.toMatch(/\bEXECUTE\s+format\b/i)
  })

  it('la cabecera dice que no programa avisos sobre nada, de qué depende, y trae los SELECT de solo lectura de antes y de después', () => {
    expect(migration).toMatch(
      /ESTA MIGRACIÓN NO PROGRAMA AVISOS SOBRE NADA NI CAMBIA EL COMPORTAMIENTO DE NINGÚN DOCUMENTO/,
    )
    expect(migration).toMatch(
      /DEPENDE de 20261008100000 \(S1: vehicle_notes\), 20261008150000 \(paso 4: vehicle_documents\.expires_on\)\s*\n--\s*y 20261008160000/,
    )
    expect(migration).toMatch(/AS columnas_existen,/)
    expect(migration).toMatch(/AS enum_nuevo;/)
    expect(migration).toMatch(/AS tipos_que_vencen,/)
    expect(migration).toMatch(/AS job_programado;/)
  })

  it('el DO aborta sin S1, sin el paso 4 o sin los dos valores del enum', () => {
    expect(code).toMatch(
      /IF to_regclass\('public\.vehicle_notes'\) IS NULL THEN\s+RAISE EXCEPTION/,
    )
    expect(code).toMatch(
      /column_name = 'expires_on'\) THEN\s+RAISE EXCEPTION 'Falta 20261008150000/,
    )
    expect(code).toMatch(
      /'document_renewal_requested'\)\) <> 2 THEN\s+RAISE EXCEPTION 'Falta 20261008160000/,
    )
  })

  it('no hay tabla, política, clave ni GRANT de columna nuevos', () => {
    expect(code).not.toMatch(/CREATE\s+TABLE|CREATE\s+POLICY|ALTER\s+POLICY/i)
    expect(code).not.toMatch(
      /INSERT INTO public\.(permissions|role_permissions)/i,
    )
    expect(code).not.toMatch(/GRANT\s+\w+\s*\(/i)
    expect(code).not.toMatch(/GRANT\s+[^;]*\bON\s+(TABLE\s+)?public\./i)
  })

  it('cada función que crea lleva su REVOKE a PUBLIC y a anon, estático y con la firma completa; seis, ni una más', () => {
    for (const f of FUNCTIONS) {
      expect(migration, f.fn).toContain(
        `REVOKE ALL ON FUNCTION ${f.signature} FROM PUBLIC;`,
      )
      expect(migration, f.fn).toContain(
        `REVOKE ALL ON FUNCTION ${f.signature} FROM anon;`,
      )
    }
    const defined = [
      ...migration.matchAll(
        /^CREATE (?:OR REPLACE )?FUNCTION public\.([a-z_]+)\(/gm,
      ),
    ].map((m) => m[1])
    expect(defined.sort()).toEqual(FUNCTIONS.map((f) => f.fn).sort())
  })

  it('no redefine change_vehicle_state ni ninguna cuenta del paso 4 (D6 es del paso 4 y no se toca)', () => {
    for (const fn of [
      'change_vehicle_state',
      '_vehicle_doc_requirement_counts',
      '_vehicle_doc_matching_count',
      'logistics_admin_operations_facts',
      'logistics_document_coverage',
      'logistics_chain_summary',
      'logistics_inbox_facts',
    ]) {
      expect(migration, fn).not.toMatch(
        new RegExp(`FUNCTION "?public"?\\."?${fn}"?\\(`),
      )
    }
  })
})

describe('el catálogo', () => {
  it('las columnas de document_types: modo cerrado, días positivos, y sin modo no hay días', () => {
    expect(sqlCheckConstraint('document_types_expiry_mode_check')).toEqual({
      table: 'document_types',
      definition:
        "CHECK (expiry_mode = ANY (ARRAY['renew'::text, 'request'::text]))",
    })
    expect(
      sqlCheckConstraint('document_types_default_validity_days_check'),
    ).toEqual({
      table: 'document_types',
      definition: 'CHECK (default_validity_days > 0)',
    })
    expect(sqlCheckConstraint('document_types_expiry_warn_days_check')).toEqual(
      {
        table: 'document_types',
        definition: 'CHECK (expiry_warn_days >= 0)',
      },
    )
    expect(
      sqlCheckConstraint('document_types_expiry_days_need_mode_check'),
    ).toEqual({
      table: 'document_types',
      definition:
        'CHECK (expiry_mode IS NOT NULL OR default_validity_days IS NULL AND expiry_warn_days IS NULL)',
    })
    expect(code).toMatch(
      /ADD COLUMN expiry_mode text,\s+ADD COLUMN default_validity_days integer,\s+ADD COLUMN expiry_warn_days integer,/,
    )
    expect(code).not.toMatch(/expiry_mode text\s+(NOT NULL|DEFAULT)/i)
  })

  it('el trigger de la fecha obligatoria: BEFORE INSERT y UPDATE OF status de vehicle_documents', () => {
    expect(sqlTrigger('trg_vehicle_documents_expiry_required')).toEqual({
      table: 'vehicle_documents',
      timing: 'BEFORE',
      events: ['INSERT', 'UPDATE'],
      execFunction: 'enforce_vehicle_document_expiry_on_approve',
      enabled: true,
    })
    expect(code).toMatch(
      /BEFORE INSERT OR UPDATE OF status ON public\.vehicle_documents/,
    )
  })

  it('quién es DEFINER: las cuatro que leen de otros o insertan notificaciones; el trigger y el helper no', () => {
    for (const f of FUNCTIONS) {
      expect(sqlFunction(f.fn).securityDefiner, f.fn).toBe(f.definer)
      expect(sqlFunction(f.fn).config, f.fn).toEqual(['search_path=public'])
    }
  })

  it('las fechas son de La Paz, nunca current_date (UTC: a las 20:00 de Bolivia ya es mañana)', () => {
    for (const fn of [
      'notify_document_expiry',
      'request_vehicle_document_renewal',
    ]) {
      const src = sqlFunction(fn).src
      expect(src, fn).toContain("(now() at time zone 'America/La_Paz')::date")
      expect(src.replace(/--.*$/gm, ''), fn).not.toMatch(/current_date/i)
    }
    expect(sqlFunction('notify_document_expiry').src).toContain(
      "(n.created_at at time zone 'America/La_Paz')::date",
    )
  })

  it('el aviso usa los mismos helpers de clave y alcance que el de tributos', () => {
    const src = sqlFunction('notify_document_expiry').src
    expect(src).toContain(
      "public._user_has_permission(p.id, 'logistics.document.write')",
    )
    expect(src).toContain(
      "public._user_has_permission(p.id, 'logistics.section.read')",
    )
    expect(src).toContain(
      'public._user_can_access_vehicle_logistics(p.id, st.vehicle_id)',
    )
    expect(src).toContain("st.expiry_mode = 'request'")
    expect(src).toContain('and not s.is_final')
    expect(src).toContain('where v.deleted_at is null')
  })

  it('la RPC y la lista de destinatarios usan la MISMA definición de alcance', () => {
    expect(sqlFunction('request_vehicle_document_renewal').src).toContain(
      'public._document_renewal_recipient_ok(p_recipient_id, p_vehicle_id)',
    )
    expect(sqlFunction('vehicle_document_renewal_recipients').src).toContain(
      'public._document_renewal_recipient_ok(p.id, p_vehicle_id)',
    )
  })

  it('un conflicto de edición es PT409, nunca 40001', () => {
    const src = sqlFunction('set_document_type_expiry').src.replace(
      /--.*$/gm,
      '',
    )
    expect(src).toContain("errcode = 'PT409'")
    expect(src).not.toContain('40001')
  })
})

describe('la conducta (sonda): el seed, el job y la ACL', () => {
  it('ningún tipo del seed vence y el aviso no inserta nada (como producción al aplicarla)', () => {
    expect(probe.seed).toEqual({
      documentTypes: 11,
      typesThatExpire: 0,
      notificationsFromSeed: 0,
    })
  })

  it('el job logistics-document-expiry queda programado a las 12:50 UTC después del reset', () => {
    expect(probe.cron).toEqual({
      scheduled: true,
      schedule: '50 12 * * *',
      command: 'SELECT public.notify_document_expiry();',
    })
  })

  it('anon no ejecuta nada; el aviso y el helper son internos', () => {
    for (const f of FUNCTIONS) {
      const key = Object.keys(probe.acl).find((k) =>
        k.startsWith(`public.${f.fn}(`),
      )
      expect(key, f.fn).toBeDefined()
      const acl = probe.acl[key!]!
      expect(acl.anon, f.fn).toBe(false)
      expect(acl.serviceRole, f.fn).toBe(true)
      if (f.authenticated != null) {
        expect(acl.authenticated, f.fn).toBe(f.authenticated)
      }
    }
  })
})

describe('la conducta (sonda): qué vence (set_document_type_expiry)', () => {
  const c = probe.config

  it('marcar «vence / renovar», 365 días de vigencia y aviso a 30: se guarda y queda auditado con antes y después', () => {
    expect(c.first).toEqual(OK)
    expect(c.row).toEqual({
      expiry_mode: 'renew',
      default_validity_days: 365,
      expiry_warn_days: 30,
    })
    expect(c.audit).toEqual({
      count: 1,
      old: {
        name: 'SondaDrn Seguro',
        expiry_mode: null,
        default_validity_days: null,
        expiry_warn_days: null,
      },
      new: {
        name: 'SondaDrn Seguro',
        expiry_mode: 'renew',
        default_validity_days: 365,
        expiry_warn_days: 30,
      },
    })
  })

  it('lo mismo otra vez no escribe ni audita', () => {
    expect(c.noChange).toEqual({ outcome: OK, auditCount: 1 })
  })

  it('con el updated_at de otra pestaña: PT409', () => {
    expect(c.stale).toEqual({
      sqlstate: 'PT409',
      message:
        'Este tipo de documento cambió en otra pestaña o por otra persona mientras lo editabas. Recargá la pantalla para ver cómo quedó.',
    })
  })

  it('sin logistics.catalog.write: 42501; anon: 42501 (sin EXECUTE)', () => {
    expect(c.withoutKey).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para editar el catálogo de documentos.',
    })
    expect(c.anon.sqlstate).toBe('42501')
  })

  it('los valores fuera de regla, con su SQLSTATE y en castellano', () => {
    expect(c.badMode).toEqual({
      sqlstate: '22023',
      message: 'El modo de vencimiento «expire» no existe.',
    })
    expect(c.daysWithoutMode).toEqual({
      sqlstate: '22023',
      message: 'Un tipo que no vence no lleva vigencia ni días de aviso.',
    })
    expect(c.zeroValidity).toEqual({
      sqlstate: '23514',
      message: 'La vigencia sugerida tiene que ser de al menos un día.',
    })
    expect(c.negativeWarn).toEqual({
      sqlstate: '23514',
      message: 'Los días de aviso no pueden ser negativos.',
    })
    expect(c.notFound).toEqual({
      sqlstate: '23503',
      message: 'El tipo de documento UUID no existe.',
    })
  })

  it('desmarcar deja el tipo sin vencer y sin días', () => {
    expect(c.cleared).toEqual({
      outcome: OK,
      row: {
        expiry_mode: null,
        default_validity_days: null,
        expiry_warn_days: null,
      },
    })
  })

  it('la tabla misma rechaza un modo inventado y días sin modo, aunque se escriba sin la RPC', () => {
    expect(c.checkBadMode).toMatch(/document_types_expiry_mode_check/)
    expect(c.checkDaysWithoutMode).toMatch(
      /document_types_expiry_days_need_mode_check/,
    )
  })
})

describe('la conducta (sonda): la fecha es obligatoria para aprobar un tipo que vence (C5, D10)', () => {
  const t = probe.trigger
  const NEEDS_DATE = {
    sqlstate: '23514',
    message: 'Cargá la fecha de vencimiento antes de aprobar.',
  }

  it('aprobar sin fecha lo rechaza la base aunque se llame directo a la API; con fecha, pasa', () => {
    expect(t.approveWithoutDate).toEqual(NEEDS_DATE)
    expect(t.approveWithDate).toEqual(OK)
  })

  it('tampoco por la puerta lateral: insertarlo ya aprobado, o pasar de rechazado a aprobado', () => {
    expect(t.insertApprovedWithoutDate).toEqual(NEEDS_DATE)
    expect(t.rejectedToApprovedWithoutDate).toEqual(NEEDS_DATE)
  })

  it('un tipo que no vence se aprueba sin fecha, como siempre', () => {
    expect(t.plainTypeWithoutDate).toEqual(OK)
  })

  it('los aprobados sin fecha de antes del cambio siguen aprobados, siguen contando y se pueden editar', () => {
    expect(t.legacyStillApproved).toBe(true)
    expect(t.legacyStillCounts).toBe(1)
    expect(t.legacyEditNotes).toEqual(OK)
  })
})

describe('la conducta (sonda): los avisos (notify_document_expiry)', () => {
  const n = probe.notify
  const STAFF = { owner: 1, admins: 2 }

  it('el oráculo de destinatarios con read.all: dueño y dos admins', () => {
    expect(n.staffWithReadAll).toBe(3)
  })

  it('vence en 20 días con aviso de 30: avisa UNA vez; la segunda corrida del mismo día no duplica; después avisa el día que vence y el siguiente, y calla', () => {
    expect(n.lifecycle).toEqual({
      dia0: 1,
      dia0SegundaCorrida: 1,
      dia1: 1,
      vispera: 1,
      diaQueVence: 2,
      diaQueVenceSegundaCorrida: 2,
      diaSiguiente: 3,
      dosDiasDespues: 3,
      diezDiasMas: 3,
    })
    expect(n.lifecycleTitles).toEqual([
      'Documento por vencer',
      'Un documento vence hoy',
      'Documento vencido',
    ])
    expect(n.lifecycleBodies).toEqual([
      'El vehículo "SondaDrn win": «SondaDrn Seguro» vence el {hoy+20} (en 20 días).',
      'El vehículo "SondaDrn win": «SondaDrn Seguro» vence hoy ({hoy+0}).',
      'El vehículo "SondaDrn win": «SondaDrn Seguro» venció ayer ({hoy-1}).',
    ])
  })

  it('a quién: clave de documentos + sección + alcance; no a quien no ve el vehículo ni a quien no tiene la sección', () => {
    const none = { advKeys: 0, advNoSec: 0, advCreator: 0, advOther: 0 }
    // Vehículo del dueño: sólo quienes tienen read.all.
    expect(n.recipients['win']).toEqual({ ...STAFF, ...none })
    // Vehículo que registró el asesor con las dos claves: él también.
    expect(n.recipients['keys']).toEqual({ ...STAFF, ...none, advKeys: 1 })
    // Vehículo que registró el asesor con document.write sin la sección: él no.
    expect(n.recipients['nosec']).toEqual({ ...STAFF, ...none })
  })

  it("en los tipos 'request' avisa además a quien registró el vehículo; en los 'renew', no", () => {
    const none = { advKeys: 0, advNoSec: 0, advOther: 0 }
    expect(n.recipients['req']).toEqual({ ...STAFF, ...none, advCreator: 1 })
    expect(n.recipients['renewByCreator']).toEqual({
      ...STAFF,
      ...none,
      advCreator: 0,
    })
  })

  it('dos tipos que vencen en el mismo vehículo: UNA notificación por persona con la lista (a quien registró, sólo los de pedir)', () => {
    expect(n.twoTypes).toEqual({
      ownerCount: 1,
      ownerBody:
        'El vehículo "SondaDrn two": «SondaDrn Seguro» vence el {hoy+10} (en 10 días); «SondaDrn Poliza» vence el {hoy+15} (en 15 días).',
      creatorCount: 1,
      creatorBody:
        'El vehículo "SondaDrn two": «SondaDrn Poliza» vence el {hoy+15} (en 15 días).',
    })
  })

  it('callan: fase final, papelera, renovado, lejos de la ventana, sin fecha, por revisar', () => {
    for (const k of [
      'final',
      'trash',
      'renewed',
      'far',
      'legacy',
      'uploaded',
      'nowarn',
      'trig',
    ]) {
      expect(n.perVehicle[k], k).toBe(0)
    }
    expect(n.perVehicle['win']).toBe(3)
    expect(n.perVehicle['req']).toBe(4)
  })

  it('sin días de aviso: calla en la ventana y avisa el día que vence', () => {
    expect(n.noWarn).toEqual({ beforeDue: 0, onDue: 1 })
  })

  it('renovado (un aprobado nuevo con fecha lejana) después del primer aviso: los avisos se cortan', () => {
    expect(n.renewedAfterNotice).toEqual({ afterFirstRun: 1, onOldDueDate: 1 })
  })

  it('el destino: ref_table vehicles (el enlace existente lleva a la ficha) y el tipo document_expiring', () => {
    expect(n.refTables).toEqual(['vehicles'])
    expect(n.types).toEqual(['document_expiring'])
  })
})

describe('la conducta (sonda): pedir la renovación', () => {
  const r = probe.request

  it('la lista: quien registró el vehículo primero, después quienes lo ven; sin quien pide y sin quien no lo ve', () => {
    expect(r.recipients).toEqual([
      { name: 'Diego Vargas', isCreator: true },
      { name: 'Andrea Peñaloza', isCreator: false },
      { name: 'Laura Quispe', isCreator: false },
    ])
  })

  it('la lista y la RPC aplican el mismo alcance: ningún perfil figura en una y la otra lo rechaza', () => {
    expect(r.recipientsMismatch).toBe(0)
  })

  it('caso feliz: notificación al elegido y nota en el bloc con autor quien pide', () => {
    expect(r.ok).toEqual({ outcome: OK, notified: true, hasNoteId: true })
    expect(r.notification).toEqual({
      count: 1,
      title: 'Te pidieron renovar un documento',
      body: 'Carlos Mendoza te pidió la renovación de «SondaDrn Poliza» (vence el {hoy+20}) del vehículo "SondaDrn rpc": Llamar a la aseguradora',
      refTable: 'vehicles',
      seenByRecipient: 1,
    })
    expect(r.note).toEqual({
      count: 1,
      body: 'Pedí la renovación de «SondaDrn Poliza» (vence el {hoy+20}) a Diego Vargas: Llamar a la aseguradora',
      authorIsRequester: true,
      isLoose: true,
      seenByRecipient: 1,
    })
  })

  it('dos pedidos iguales seguidos no duplican ni la notificación ni la nota', () => {
    expect(r.repeat).toEqual({
      outcome: OK,
      notified: false,
      notifications: 1,
      notes: 1,
    })
  })

  it('sin nota (o en blanco): el aviso termina en punto', () => {
    expect(r.withoutNote).toEqual({
      outcome: OK,
      notificationBody:
        'Carlos Mendoza te pidió la renovación de «SondaDrn Poliza» (vence el {hoy+20}) del vehículo "SondaDrn rpc".',
    })
  })

  it('22023: el destinatario no ve el vehículo, o el tipo no es de pedir', () => {
    expect(r.recipientCannotSee).toEqual({
      sqlstate: '22023',
      message:
        'Esa persona no ve la logística de este vehículo: elegí a alguien del equipo que lo vea.',
    })
    expect(r.typeNotRequest).toEqual({
      sqlstate: '22023',
      message:
        'Ese tipo de documento no se renueva pidiéndolo: en el catálogo tiene que estar marcado «Pedir la renovación».',
    })
  })

  it('42501: sin logistics.document.write, con la clave pero fuera de alcance, en la papelera, anon; y la lista con el mismo gate', () => {
    expect(r.callerWithoutKey).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para pedir la renovación de un documento.',
    })
    const OUT = {
      sqlstate: '42501',
      message: 'El vehículo no existe o no está a tu alcance.',
    }
    expect(r.callerOutOfScope).toEqual(OUT)
    expect(r.trashed).toEqual(OUT)
    expect(r.anon.sqlstate).toBe('42501')
    expect(r.recipientsWithoutKey).toEqual(r.callerWithoutKey)
  })

  it('el tope de 2000 de la nota es para el texto entero: se rechaza antes de escribir nada', () => {
    expect(r.tooLong).toEqual({
      sqlstate: '23514',
      message:
        'La nota es demasiado larga: el pedido entero, con el documento y la persona, admite hasta 2000 caracteres.',
    })
  })
})

describe('la conducta (sonda): «Hacer que bloquee» sigue con la regla del paso 4', () => {
  it('de tres en la fase (vigente, vencido y uno de antes sin fecha), quedaría fuera sólo el vencido', () => {
    expect(probe.impact).toEqual({ checked: 3, unmet: 1 })
  })
})

describe('nada cambia hasta que el dueño marque un tipo como «vence»', () => {
  it('la mitad «mismo comportamiento» de la sonda del paso 4, sobre la base CON esta migración, es igual a su golden (capturado antes del paso 4)', () => {
    const before = JSON.parse(
      readFileSync(
        path.resolve(
          import.meta.dirname,
          '../../../../test/sql-parity/documentos-vencidos.pre.json',
        ),
        'utf8',
      ),
    ) as DocumentosVencidosMismoComportamiento
    expect(documentosVencidosProbe().mismoComportamiento).toEqual(before)
  })
})

describe('el front: los dos avisos nuevos se ven, tienen etiqueta y abren la ficha del vehículo', () => {
  it('document_expiring y document_renewal_requested: visibles, rotulados y con enlace a /vehiculos/usa/:id', () => {
    expect(probe.notify.types).toEqual(['document_expiring'])
    const types: NotificationType[] = [
      'document_expiring',
      'document_renewal_requested',
    ]
    for (const type of types) {
      const n = { type, ref_table: 'vehicles', ref_id: 'V1' }
      expect(isNotificationVisible(n), type).toBe(true)
      expect(refHref(n), type).toBe('/vehiculos/usa/V1')
      expect(notificationTypeLabel[type], type).toBeTruthy()
    }
    expect(probe.request.notification.refTable).toBe('vehicles')
  })
})
