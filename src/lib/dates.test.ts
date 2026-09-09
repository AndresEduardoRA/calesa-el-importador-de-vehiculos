import { describe, expect, it } from 'vitest'
import { boliviaDateKey, boliviaMidnightISO } from './dates'

describe('boliviaMidnightISO', () => {
  it('ancla una fecha a medianoche de Bolivia (04:00 UTC), no medianoche UTC', () => {
    const iso = boliviaMidnightISO('2026-03-01')
    expect(iso).toBe('2026-03-01T04:00:00.000Z')
  })

  it('round-tripea: guardar el 1 de marzo se lee como 1 de marzo en Bolivia, nunca 29 de febrero', () => {
    // 2028 es bisiesto — es el caso donde un corrimiento de un día se nota.
    const iso = boliviaMidnightISO('2028-03-01')
    expect(iso).not.toBeNull()
    expect(boliviaDateKey(iso as string)).toBe('2028-03-01')
  })

  it('no corre el día en un cambio de año', () => {
    const iso = boliviaMidnightISO('2026-01-01')
    expect(iso).not.toBeNull()
    expect(boliviaDateKey(iso as string)).toBe('2026-01-01')
  })

  it('null pasa a través como null', () => {
    expect(boliviaMidnightISO(null)).toBeNull()
  })

  it('es idempotente: guardar el mismo valor dos veces da el mismo instante', () => {
    const first = boliviaMidnightISO('2026-03-01')
    const second = boliviaMidnightISO('2026-03-01')
    expect(second).toBe(first)
  })
})
