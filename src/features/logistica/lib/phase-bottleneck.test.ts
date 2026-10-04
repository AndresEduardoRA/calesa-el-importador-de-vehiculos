import { describe, expect, it } from 'vitest'
import { bottleneckScore, bottleneckStateId } from './phase-bottleneck'
import type { StalePolicy } from '@/features/configuracion/lib/stale-policy'

const ON: StalePolicy = { enabled: true, defaultDays: 15 }
const OFF: StalePolicy = { enabled: false, defaultDays: 15 }

describe('bottleneckScore', () => {
  it('mide Δ contra el umbral propio, no magnitud pura', () => {
    // 40 días con umbral 60 está MEJOR que 20 con umbral 10, aunque el
    // promedio sea el doble. Es la razón de ser de la función.
    const holgada = bottleneckScore(
      { stateId: 'a', avgDays: 40, staleAfterDays: 60 },
      ON,
    )
    const apretada = bottleneckScore(
      { stateId: 'b', avgDays: 20, staleAfterDays: 10 },
      ON,
    )
    expect(holgada).toBeLessThan(apretada!)
  })

  it('sin umbral propio usa el default de configuración', () => {
    expect(
      bottleneckScore({ stateId: 'a', avgDays: 30, staleAfterDays: null }, ON),
    ).toBe(2)
  })

  it('umbral 0 es el opt-out explícito: cae a la magnitud', () => {
    expect(
      bottleneckScore({ stateId: 'a', avgDays: 7, staleAfterDays: 0 }, ON),
    ).toBe(7)
  })

  it('con la alerta por demora apagada no hay umbral, ni siquiera el propio: cae a la magnitud', () => {
    expect(
      bottleneckScore({ stateId: 'a', avgDays: 30, staleAfterDays: 10 }, OFF),
    ).toBe(30)
    expect(
      bottleneckScore({ stateId: 'a', avgDays: 30, staleAfterDays: null }, OFF),
    ).toBe(30)
  })

  it('sin promedio no puntúa: null, no cero', () => {
    // Cero afirmaría que la etapa es instantánea; lo que pasa es que todavía
    // no tiene ninguna estadía cerrada.
    expect(
      bottleneckScore({ stateId: 'a', avgDays: null, staleAfterDays: 10 }, ON),
    ).toBeNull()
  })
})

describe('bottleneckStateId', () => {
  it('elige el peor Δ', () => {
    expect(
      bottleneckStateId(
        [
          { stateId: 'a', avgDays: 40, staleAfterDays: 60 },
          { stateId: 'b', avgDays: 20, staleAfterDays: 10 },
          { stateId: 'c', avgDays: 11, staleAfterDays: null },
        ],
        ON,
      ),
    ).toBe('b')
  })

  it('una fase sin datos nunca gana, aunque sea la única con algo raro', () => {
    expect(
      bottleneckStateId(
        [
          { stateId: 'sin-datos', avgDays: null, staleAfterDays: 1 },
          { stateId: 'con-datos', avgDays: 1, staleAfterDays: 100 },
        ],
        ON,
      ),
    ).toBe('con-datos')
  })

  it('sin ninguna fase con estadías cerradas devuelve null', () => {
    expect(
      bottleneckStateId(
        [{ stateId: 'a', avgDays: null, staleAfterDays: 10 }],
        ON,
      ),
    ).toBeNull()
  })

  it('con la lista vacía devuelve null', () => {
    expect(bottleneckStateId([], ON)).toBeNull()
  })
})
