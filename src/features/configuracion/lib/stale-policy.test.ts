import { describe, expect, it } from 'vitest'
import {
  effectiveStaleThreshold,
  resolveStalePolicy,
  STALE_DAYS_FALLBACK,
} from './stale-policy'

describe('resolveStalePolicy', () => {
  it('sin fila en flow_settings la alerta de USA está encendida (es lo de hoy)', () => {
    expect(resolveStalePolicy({ stored: null, appDefaultDays: 10 })).toEqual({
      enabled: true,
      defaultDays: 10,
    })
  })

  it('una fila con la alerta apagada la apaga', () => {
    expect(
      resolveStalePolicy({ stored: { stale_alert: false }, appDefaultDays: 10 })
        .enabled,
    ).toBe(false)
  })

  it('sin valor en app_settings cae al fallback', () => {
    expect(
      resolveStalePolicy({ stored: null, appDefaultDays: undefined })
        .defaultDays,
    ).toBe(STALE_DAYS_FALLBACK)
  })

  it('los flujos que todavía no soportan la demora nunca la tienen encendida', () => {
    for (const flow of ['china', 'parts'] as const) {
      expect(
        resolveStalePolicy({
          flow,
          stored: { stale_alert: true },
          appDefaultDays: 10,
        }).enabled,
      ).toBe(false)
    }
  })
})

describe('effectiveStaleThreshold', () => {
  const on = { enabled: true, defaultDays: 15 }
  const off = { enabled: false, defaultDays: 15 }

  it('encendida: propio, o el por defecto si es nulo; 0 es el opt-out de la fase', () => {
    expect(effectiveStaleThreshold(on, null)).toBe(15)
    expect(effectiveStaleThreshold(on, undefined)).toBe(15)
    expect(effectiveStaleThreshold(on, 7)).toBe(7)
    expect(effectiveStaleThreshold(on, 0)).toBe(0)
  })

  it('apagada: 0 para toda fase, también la que tiene umbral propio', () => {
    expect(effectiveStaleThreshold(off, null)).toBe(0)
    expect(effectiveStaleThreshold(off, 7)).toBe(0)
    expect(effectiveStaleThreshold(off, 0)).toBe(0)
  })
})
