import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dayLabel, groupAuditLogsByDay } from './group-by-day'

describe('groupAuditLogsByDay', () => {
  it('agrupa por día calendario en America/La_Paz, no en UTC', () => {
    // 03:30Z = 31 dic 23:30 en Bolivia (UTC-4); 05:30Z = 1 ene 01:30 en Bolivia.
    // Mismo día UTC, dos días distintos en Bolivia.
    const rows = [
      { id: 1, created_at: '2026-01-01T03:30:00Z' },
      { id: 2, created_at: '2026-01-01T05:30:00Z' },
    ]
    const groups = groupAuditLogsByDay(rows)
    expect(groups.map((g) => g.key)).toEqual(['2025-12-31', '2026-01-01'])
    expect(groups[0]?.rows).toEqual([rows[0]])
    expect(groups[1]?.rows).toEqual([rows[1]])
  })

  it('preserva el orden de inserción (asume filas ya ordenadas por created_at desc)', () => {
    const rows = [
      { id: 1, created_at: '2026-02-03T12:00:00Z' },
      { id: 2, created_at: '2026-02-02T12:00:00Z' },
      { id: 3, created_at: '2026-02-02T10:00:00Z' },
    ]
    const groups = groupAuditLogsByDay(rows)
    expect(groups.map((g) => g.key)).toEqual(['2026-02-03', '2026-02-02'])
    expect(groups[1]?.count).toBe(2)
  })
})

describe('dayLabel', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Mediodía UTC == 08:00 en Bolivia (UTC-4): mismo día calendario en ambos.
    vi.setSystemTime(new Date('2026-09-02T12:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('devuelve "Hoy" para la fecha actual en Bolivia', () => {
    expect(dayLabel('2026-09-02')).toBe('Hoy')
  })

  it('devuelve "Ayer" para el día anterior', () => {
    expect(dayLabel('2026-09-01')).toBe('Ayer')
  })

  it('devuelve la fecha larga en español para el resto', () => {
    expect(dayLabel('2026-08-15')).toBe('Sábado 15 de agosto de 2026')
  })
})
