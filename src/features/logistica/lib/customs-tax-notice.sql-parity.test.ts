import { describe, expect, it } from 'vitest'

import { customsTaxNoticeProbe } from '../../../../test/sql-parity/catalog'
import { isNotificationVisible } from '@/features/notificaciones/lib/notification-visibility'
import { refHref } from '@/features/notificaciones/lib/notification-href'

/**
 * El aviso de plazo de tributos, medido por comportamiento (revocación de la política del
 * 2026-09-23; migración 20261005190000, `docs/DECISIONES.md`, 2026-10-05; destinatarios por clave y
 * alcance desde 20261005200000, H11). Lee la sonda congelada en
 * `schema-snapshot.json` (`test/sql-parity/customs-tax-notice-probe.ts`: `notify_customs_tax_due` corrida
 * como postgres, sin sesión, como pg_cron), así que no necesita la base levantada.
 *
 * «Inserta y se ve»: la mitad de «inserta» es la sonda; la de «se ve» es cruzar lo que insertó con las
 * dos funciones del front que deciden si una notificación aparece y a dónde lleva.
 */

const probe = customsTaxNoticeProbe()

describe('notify_customs_tax_due: qué avisa', () => {
  it('hay a quién avisar: activos y no bloqueados con la clave de declaraciones, la de la sección y «todos» (en el seed, dueño y admins)', () => {
    expect(probe.recipients).toBeGreaterThanOrEqual(2)
  })

  it('avisa a cada destinatario de la DUI que vence en la ventana, la vencida hace poco y la parcial', () => {
    const n = probe.recipients
    expect(probe.notified).toMatchObject({
      // + el rol adicional con la sección, por la DUI de su vehículo (ver abajo).
      unpaid: n + 1,
      overdue: n,
      partial: n,
      today: n,
    })
  })

  it('por clave y alcance (H11): un rol adicional con declaraciones y la sección recibe el aviso de la DUI que ve, no el de una ajena; sin la sección, ninguno', () => {
    expect(probe.byKey).toEqual({
      withSectionOwn: 1,
      withSectionForeign: 0,
      withoutSectionOwn: 0,
    })
  })

  it('NO avisa la DUI pagada (hasta 20261005190000 el cron no miraba el pago), la lejana ni la vencida hace mucho', () => {
    expect(probe.notified['paid']).toBe(0)
    expect(probe.notified['far']).toBe(0)
    expect(probe.notified['tooold']).toBe(0)
  })

  it('la ventana de 24 h: correrlo de nuevo no duplica', () => {
    expect(probe.afterSecondRun).toEqual(probe.notified)
  })

  it('el texto distingue por vencer, vence hoy y vencido', () => {
    expect(probe.shape.unpaidTitle).toBe('Tributos por vencer')
    expect(probe.shape.todayTitle).toBe('Los tributos vencen hoy')
    expect(probe.shape.overdueTitle).toBe('Plazo de tributos VENCIDO')
  })
})

describe('notify_customs_tax_due: se ve y lleva a la declaración', () => {
  it('inserta customs_tax_due apuntando a customs_declarations', () => {
    expect(probe.shape.types).toEqual(['customs_tax_due'])
    expect(probe.shape.refTables).toEqual(['customs_declarations'])
  })

  it('lo insertado pasa el filtro de visibilidad de la campanita, el listado y el push', () => {
    for (const refTable of probe.shape.refTables) {
      for (const type of probe.shape.types) {
        expect(isNotificationVisible({ type, ref_table: refTable })).toBe(true)
      }
    }
  })

  it('y su enlace abre la declaración', () => {
    expect(refHref({ ref_table: 'customs_declarations', ref_id: 'D1' })).toBe(
      '/logistica/declaraciones/D1',
    )
  })
})

describe('lo retirado con la política', () => {
  it('notify_shipment_eta_due ya no existe y ningún job la llama', () => {
    expect(probe.retired.shipmentEtaFunctionExists).toBe(false)
    expect(probe.retired.shipmentEtaJobScheduled).toBe(false)
  })

  it('el valor shipment_eta_due del enum SE CONSERVA (Postgres no quita un valor; las notificaciones viejas siguen ahí)', () => {
    expect(probe.retired.shipmentEtaEnumValueKept).toBe(true)
    expect(
      isNotificationVisible({
        type: 'shipment_eta_due',
        ref_table: 'shipments',
      }),
    ).toBe(false)
  })
})

describe('el job y la ACL', () => {
  it('logistics-customs-tax-due está programado y llama a la función', () => {
    expect(probe.cron.taxJobScheduled).toBe(true)
    expect(probe.cron.taxJobCommand).toMatch(/notify_customs_tax_due\(\)/)
  })

  it('sólo service_role la ejecuta: ni anon ni authenticated', () => {
    expect(probe.acl).toEqual({
      anon: false,
      authenticated: false,
      serviceRole: true,
    })
  })
})
