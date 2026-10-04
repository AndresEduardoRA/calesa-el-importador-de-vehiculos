import { describe, expect, it } from 'vitest'

import {
  flowRulesProbe,
  sqlFunction,
  sqlPolicy,
  sqlTrigger,
  tablePolicies,
} from '../../../../test/sql-parity/catalog'
import type { FlowKind } from './flow-model'
import {
  FLOW_RULE_DEFAULTS,
  FLOW_RULES,
  FLOW_SUPPORT,
  resolveFlowRules,
} from './flow-rules'

/**
 * F1 de docs/flujos-por-origen.md (§4): las reglas de un flujo como dato. El
 * TypeScript (`FLOW_SUPPORT`, `FLOW_RULE_DEFAULTS`, `resolveFlowRules`) y el SQL
 * (`_flow_supports`, `_flow_rule_default`, `flow_rule_enabled`) son dos copias de
 * la misma tabla: este test es lo que impide que una se mueva sin la otra.
 * Todo sale de la sonda (`test/sql-parity/flow-rules-probe.ts`, actores reales
 * dentro de un `BEGIN … ROLLBACK`). No necesita una base levantada.
 */

const probe = flowRulesProbe()
const FLOWS = ['usa', 'china', 'parts'] as const satisfies readonly FlowKind[]

describe('las tres tablas de verdad: SQL y TypeScript dicen lo mismo', () => {
  it.each(FLOWS)('%s: qué reglas soporta el código', (flow) => {
    for (const rule of FLOW_RULES) {
      expect(probe.support[flow]?.[rule], `${flow}.${rule}`).toBe(
        FLOW_SUPPORT[flow][rule],
      )
    }
  })

  it.each(FLOWS)('%s: con qué valor nace cada regla', (flow) => {
    for (const rule of FLOW_RULES) {
      expect(probe.defaults[flow]?.[rule], `${flow}.${rule}`).toBe(
        FLOW_RULE_DEFAULTS[flow][rule],
      )
    }
  })

  it.each(FLOWS)(
    '%s: sin fila en flow_settings valen soportada Y encendida',
    (flow) => {
      for (const rule of FLOW_RULES) {
        expect(probe.enabledNoRow[flow]?.[rule], `${flow}.${rule}`).toBe(
          resolveFlowRules(flow)[rule],
        )
      }
    },
  )

  it('sin fila la pantalla es la de hoy: USA con las cuatro encendidas, los demás con ninguna', () => {
    expect(resolveFlowRules('usa')).toEqual({
      logistics: true,
      stale_alert: true,
      public_showcase: true,
      client_portal: true,
    })
    expect(Object.values(resolveFlowRules('china')).some(Boolean)).toBe(false)
    expect(Object.values(resolveFlowRules('parts')).some(Boolean)).toBe(false)
  })

  it('nada que el código no soporta nace encendido (una regla que nadie lee no se enciende)', () => {
    for (const flow of FLOWS) {
      for (const rule of FLOW_RULES) {
        if (!FLOW_SUPPORT[flow][rule]) {
          expect(FLOW_RULE_DEFAULTS[flow][rule], `${flow}.${rule}`).toBe(false)
        }
      }
    }
  })

  it('una fila guardada manda sobre el valor por defecto, pero nunca enciende lo no soportado', () => {
    expect(resolveFlowRules('usa', { stale_alert: false }).stale_alert).toBe(
      false,
    )
    expect(resolveFlowRules('usa', { stale_alert: false }).logistics).toBe(true)
    expect(resolveFlowRules('parts', { logistics: true }).logistics).toBe(false)
  })
})

describe('set_flow_rule', () => {
  it('sin la clave de configurar ESE flujo: 42501 (también China: un asesor sin flows.china.write)', () => {
    expect(probe.setRule.advisorNoKey).toMatchObject({
      sqlstate: '42501',
      message: 'No tenés permiso para configurar el flujo de USA.',
    })
    expect(probe.setRule.chinaNoKey).toMatchObject({
      sqlstate: '42501',
      message: 'No tenés permiso para configurar el flujo de China.',
    })
  })

  it('desde C1 el dueño y el admin cruzan la puerta de China (flows.china.write): ya no es 42501', () => {
    for (const who of ['chinaOwnerCrosses', 'chinaAdminCrosses']) {
      expect(probe.setRule[who], who).toMatchObject({
        sqlstate: '22023',
        message:
          'Todavía no se puede configurar la alerta por demora en el flujo de China: ese flujo no tiene dónde leerla.',
      })
    }
  })

  it('la cuenta bloqueada no escribe', () => {
    expect(probe.setRule.blocked?.sqlstate).toBe('42501')
  })

  it('un flujo, una regla o un valor inexistente es 22023', () => {
    for (const k of ['unknownFlow', 'nullFlow', 'unknownRule', 'nullEnabled']) {
      expect(probe.setRule[k]?.sqlstate, k).toBe('22023')
    }
  })

  it('una regla que el flujo no soporta no se puede tocar (22023), antes de mirar nada más', () => {
    for (const k of ['partsUnsupported', 'partsStaleUnsupported']) {
      expect(probe.setRule[k], k).toMatchObject({ sqlstate: '22023' })
      expect(probe.setRule[k]?.message, k).toContain('Repuestos')
    }
  })

  it('es idempotente: lo que ya vale no escribe fila ni audita', () => {
    expect(probe.setRule.idempotent).toMatchObject({
      sqlstate: null,
      read: { rows: 0, audits: 0 },
    })
  })

  it('apagar una regla de marca con fases marcadas se rechaza (23514) nombrándolas', () => {
    expect(probe.setRule.marksRejected).toMatchObject({
      sqlstate: '23514',
      message:
        'Desmarcá «En subasta» y «En patio» antes de apagar la vitrina del sitio de USA.',
    })
  })

  it('apagar la demora escribe la fila entera (las cuatro reglas), firma y audita el antes y el después', () => {
    const read = probe.setRule.staleOff?.read as {
      row: Record<string, unknown>
      updatedByIsActor: boolean
      enabled: boolean
      threshold: number
      thresholdOwn: number
      audit: Record<string, unknown>
    }
    expect(probe.setRule.staleOff?.sqlstate).toBeNull()
    expect(read.row).toEqual({
      flow_key: 'usa',
      logistics: true,
      stale_alert: false,
      public_showcase: true,
      client_portal: true,
      transport_offer_from: null,
    })
    expect(read.updatedByIsActor).toBe(true)
    expect(read.enabled).toBe(false)
    // Y el umbral efectivo de TODAS las fases pasa a 0, también el propio.
    expect(read.threshold).toBe(0)
    expect(read.thresholdOwn).toBe(0)
    expect(read.audit).toEqual({
      action: 'flow_settings_updated',
      targetTable: 'flow_settings',
      old: {
        flow: 'usa',
        logistics: true,
        stale_alert: true,
        public_showcase: true,
        client_portal: true,
      },
      new: {
        flow: 'usa',
        logistics: true,
        stale_alert: false,
        public_showcase: true,
        client_portal: true,
      },
    })
  })

  it('un updated_at viejo es el conflicto de edición concurrente: PT409, nunca 40001', () => {
    expect(probe.setRule.conflict).toMatchObject({ sqlstate: 'PT409' })
    expect(probe.setRule.noConflict).toMatchObject({
      sqlstate: null,
      read: { enabled: true },
    })
  })

  it('con las marcas quitadas, la regla se apaga', () => {
    expect(probe.setRule.showcaseOff).toMatchObject({
      sqlstate: null,
      read: { enabled: false },
    })
  })
})

describe('el trigger de vehicle_states: no se marca una fase con la regla apagada', () => {
  it('apagada, marcarla por la API directa da 23514 y no escribe; también al crear la fase ya marcada', () => {
    expect(probe.setRule.markWhileOff).toMatchObject({
      sqlstate: '23514',
      message:
        'No se puede marcar «En patio» como vitrina del sitio: la vitrina está apagada en el flujo de USA.',
    })
    expect(probe.setRule.insertMarkedWhileOff?.sqlstate).toBe('23514')
  })

  it('una edición cualquiera de esa fase no se frena, ni se frena marcar otra regla que sigue encendida', () => {
    expect(probe.setRule.editWhileOff?.sqlstate).toBeNull()
    expect(probe.setRule.markLogisticsWhileOn).toMatchObject({
      sqlstate: null,
      read: { marked: true },
    })
  })

  it('con la regla encendida de nuevo, marcar anda', () => {
    expect(probe.setRule.markWhileOn).toMatchObject({
      sqlstate: null,
      read: { marked: true },
    })
  })

  it('es un BEFORE INSERT OR UPDATE sobre vehicle_states que ejecuta la función DEFINER', () => {
    expect(sqlTrigger('trg_vehicle_states_rule_marks')).toMatchObject({
      table: 'vehicle_states',
      timing: 'BEFORE',
      events: ['INSERT', 'UPDATE'],
      execFunction: 'enforce_vehicle_state_rule_marks',
      enabled: true,
    })
    expect(
      sqlFunction('enforce_vehicle_state_rule_marks').securityDefiner,
    ).toBe(true)
  })
})

describe('flow_settings no se escribe directo', () => {
  it('ni siquiera quien configura el flujo: INSERT, UPDATE y DELETE dan 42501', () => {
    for (const k of ['directInsert', 'directUpdate', 'directDelete']) {
      expect(probe.setRule[k]?.sqlstate, k).toBe('42501')
    }
  })

  it('la única política es la de lectura a authenticated', () => {
    expect(tablePolicies('flow_settings')).toEqual([
      {
        name: 'flow_settings: leer',
        command: 'SELECT',
        permissive: 'PERMISSIVE',
      },
    ])
    expect(sqlPolicy('flow_settings: leer')).toMatchObject({
      roles: ['authenticated'],
      using: 'true',
    })
  })
})

describe('ACL', () => {
  it('anon no ejecuta ninguna función nueva ni el cron', () => {
    expect(probe.acl.anonExecute).toEqual([])
  })

  it('authenticated sólo ejecuta set_flow_rule; las internas y el cron no se llaman desde la API', () => {
    expect(probe.acl.authenticatedExecute).toEqual([
      'public.set_flow_rule(text, text, boolean, timestamp with time zone)',
    ])
  })
})
