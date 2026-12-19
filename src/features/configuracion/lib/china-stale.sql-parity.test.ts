import { describe, expect, it } from 'vitest'

import { chinaStaleProbe } from '../../../../test/sql-parity/catalog'
import { FLOW_RULES, FLOW_SUPPORT } from './flow-rules'
import { effectiveStaleThreshold, resolveStalePolicy } from './stale-policy'

/**
 * D1 de `docs/DECISIONES.md` › «Flujos por origen»: la demora en China. Todo sale de la sonda
 * (`test/sql-parity/china-stale-probe.ts`: actores reales dentro de un `BEGIN … ROLLBACK`), así que no
 * necesita una base levantada. Lo que fija:
 *
 *  1. El umbral de China sale del MISMO lugar que el de USA: `flow_stale_threshold`, con el espejo
 *     `effectiveStaleThreshold` dando lo mismo sobre la misma tabla de casos.
 *  2. Con la regla apagada (como nace) el cron no avisa a nadie.
 *  3. Encendida, avisa a quien PUEDE MOVER la unidad desde su fase actual y a nadie más.
 *  4. Una vez cada 72 h.
 *  5. La edición del umbral, la regla y la ACL.
 *
 * La alerta de USA no cambia: su sonda (`flow-rules-probe.ts`) y `stale-threshold.sql-parity.test.ts`
 * siguen fijando su cuerpo y su conducta.
 */

const probe = chinaStaleProbe()

describe('flow_stale_threshold(china) y effectiveStaleThreshold: el mismo lugar que USA', () => {
  it('la tabla de casos cubre regla encendida y apagada, dos valores por defecto y umbral propio nulo, 0 y 7', () => {
    expect(probe.thresholds).toHaveLength(12)
    expect(new Set(probe.thresholds.map((c) => c.enabled))).toEqual(
      new Set([true, false]),
    )
  })

  it.each(
    chinaStaleProbe().thresholds.map((c) => [
      `alerta ${c.enabled ? 'encendida' : 'apagada'}, por defecto ${c.appDefault}, propio ${c.own ?? 'null'}`,
      c,
    ]),
  )('%s', (_label, c) => {
    const policy = resolveStalePolicy({
      flow: 'china',
      stored: { stale_alert: c.enabled },
      appDefaultDays: c.appDefault,
    })
    expect(effectiveStaleThreshold(policy, c.own)).toBe(c.threshold)
  })

  it('con la alerta apagada TODA fase da 0; encendida, 0 es opt-out, nulo hereda el por defecto y un valor es el propio', () => {
    for (const c of probe.thresholds) {
      expect(c.threshold).toBe(c.enabled ? (c.own ?? c.appDefault) : 0)
    }
  })

  it('FLOW_SUPPORT: China soporta la demora y ninguna otra regla; Repuestos, ninguna', () => {
    for (const rule of FLOW_RULES) {
      expect(FLOW_SUPPORT.china[rule], rule).toBe(rule === 'stale_alert')
      expect(FLOW_SUPPORT.parts[rule], rule).toBe(false)
    }
  })
})

describe('el cron notify_stalled_china_units', () => {
  it('con la regla apagada (como nace) no notifica a nadie, aunque haya unidades que lo merecerían', () => {
    expect(probe.ruleOff.candidatesIfOn).toBeGreaterThan(0)
    expect(probe.ruleOff.notified).toBe(0)
  })

  it('apagada de nuevo después de haber estado encendida, vuelve a callar', () => {
    expect(probe.ruleOffAgain).toBe(0)
  })

  it('encendida, notifica a quien puede mover la unidad desde su fase y a nadie más (una fila por unidad y destinatario)', () => {
    expect(probe.recipients).toEqual({
      // Salida libre: toda cuenta activa y no bloqueada con china.unit.advance (el segundo admin del
      // seed también: la sonda lo rotula por su rol para que no quede fuera de la lista).
      'abierta 20 días': ['a_adv', 'a_x', 'admin', 'otro_admin', 'owner'],
      'abierta 16 días': ['a_adv', 'a_x', 'admin', 'otro_admin', 'owner'],
      'abierta sin historial 20 días': [
        'a_adv',
        'a_x',
        'admin',
        'otro_admin',
        'owner',
      ],
      'umbral propio 5 días': ['a_adv', 'a_x', 'admin', 'otro_admin', 'owner'],
      // Dos salidas: alcanza con una libre.
      'dos salidas 20 días': ['a_adv', 'a_x', 'admin', 'otro_admin', 'owner'],
      // Salida restringida a un rol: SÓLO quien tiene la clave Y ese rol. El dueño y el admin, que
      // tienen la clave por su rol de sistema, NO reciben nada: la base no los exime.
      'restringida 20 días': ['a_x'],
    })
  })

  it('una cuenta sin china.unit.advance, o fuera de la lista de la fase, no recibe nada; tampoco una bloqueada o inactiva', () => {
    const everyone = new Set(Object.values(probe.recipients).flat())
    for (const never of ['a_read', 'a_list', 'a_blocked', 'a_inactive']) {
      expect(everyone.has(never), never).toBe(false)
    }
    // Los rótulos de la sonda dicen qué es cada actor.
    expect(probe.actors['a_list']).toContain('sin china.unit.advance')
    expect(probe.actors['a_read']).toContain('sólo china.unit.read')
  })

  it('no toma la fase final, la inactiva, la que tiene el opt-out (0), la de umbral alto, la que no pasó el umbral ni los 15 días justos', () => {
    for (const never of [
      'final 20 días',
      'fase inactiva 20 días',
      'sin alerta 20 días',
      'umbral alto 20 días',
      'abierta 2 días',
      'abierta 15 días',
    ]) {
      expect(probe.recipients[never], never).toBeUndefined()
    }
  })

  it('una fase sin transición saliente ACTIVA no avisa a nadie: la que no sale a ninguna, y la que sólo sale a una fase jubilada', () => {
    expect(probe.recipients['sin salida 20 días']).toBeUndefined()
    expect(probe.recipients['sale a una jubilada 20 días']).toBeUndefined()
  })

  it('el valor por defecto de app_settings se hereda (no se copia): con 30 días sólo avisa la fase de umbral propio 3', () => {
    expect(Object.keys(probe.appDefault30)).toEqual(['umbral propio 5 días'])
  })

  it('una vez cada 72 h: correrlo de nuevo no repite, con el aviso de hace 71 h tampoco, con el de hace 73 h sí', () => {
    // Seis unidades avisadas × sus destinatarios.
    expect(probe.window.first).toBe(
      Object.values(probe.recipients).reduce((n, who) => n + who.length, 0),
    )
    expect(probe.window.first).toBeGreaterThan(0)
    expect(probe.window.rerun).toBe(0)
    expect(probe.window.after71h).toBe(0)
    expect(probe.window.after73h).toBe(probe.window.first)
  })

  it('el aviso es del tipo propio, apunta a la unidad y dice el modelo y los días, sin el cliente', () => {
    expect(probe.sample).toEqual({
      type: 'china_unit_stalled',
      title: 'Unidad China trabada',
      body: 'La unidad "Sonda D1 abierta 20 días" lleva 20 días en "Sonda D1 abierta" (límite: 15).',
      refTable: 'china_units',
      refIsTheUnit: true,
    })
    expect(probe.sample?.body).not.toContain('cliente')
  })

  it('el cron de China no crea avisos de USA', () => {
    expect(probe.usaTouched).toBe(0)
  })

  it('el job de pg_cron existe, es diario y corre desde el deploy (sin efecto hasta que se encienda la regla)', () => {
    expect(probe.cronJob).toEqual({
      jobname: 'china-stalled-units',
      schedule: '25 12 * * *',
      active: true,
    })
  })

  it('ni anon ni authenticated ejecutan el cron: sólo pg_cron', () => {
    expect(probe.acl).toEqual({ anonExecute: [], authenticatedExecute: [] })
  })
})

describe('update_china_unit_state con stale_after_days', () => {
  it('se escribe, se limpia con null y se audita el antes y el después', () => {
    expect(probe.patch['set']).toMatchObject({
      sqlstate: null,
      read: { stale: 7, audit: { old: null, new: 7 } },
    })
    expect(probe.patch['zero']).toMatchObject({
      sqlstate: null,
      read: { stale: 0 },
    })
    expect(probe.patch['clear']).toMatchObject({
      sqlstate: null,
      read: { stale: null },
    })
  })

  it('sin cambio real no audita', () => {
    expect(probe.patch['unchanged']).toMatchObject({
      sqlstate: null,
      read: { audits: 0 },
    })
  })

  it('un valor negativo da 23514; sin flows.china.write, 42501; una clave de vehículos sigue dando 22023', () => {
    expect(probe.patch['negative']).toMatchObject({ sqlstate: '23514' })
    expect(probe.patch['noKey']).toMatchObject({
      sqlstate: '42501',
      message: 'No tenés permiso para configurar el flujo China.',
    })
    expect(probe.patch['vehicleKey']).toMatchObject({
      sqlstate: '22023',
      message: 'Campos no editables en la fase: is_logistics_phase.',
    })
  })
})

describe('set_flow_rule(china)', () => {
  it('el dueño y el admin encienden la demora; con ella el umbral efectivo de China deja de ser 0 y se audita antes y después', () => {
    expect(probe.setRule['ownerEnables']).toMatchObject({
      sqlstate: null,
      read: {
        enabled: true,
        threshold: 15,
        audit: {
          action: 'flow_settings_updated',
          targetTable: 'flow_settings',
          old: { flow: 'china', stale_alert: false },
          new: { flow: 'china', stale_alert: true },
        },
      },
    })
    expect(probe.setRule['adminEnables']).toMatchObject({
      sqlstate: null,
      read: { enabled: true },
    })
  })

  it('un asesor sin flows.china.write recibe 42501', () => {
    expect(probe.setRule['advisorNoKey']).toMatchObject({ sqlstate: '42501' })
  })

  it('las otras tres reglas siguen no soportadas en China, y la demora de Repuestos también (22023)', () => {
    for (const k of [
      'logisticsUnsupported',
      'showcaseUnsupported',
      'portalUnsupported',
      'partsStillUnsupported',
    ]) {
      expect(probe.setRule[k], k).toMatchObject({ sqlstate: '22023' })
    }
  })
})
