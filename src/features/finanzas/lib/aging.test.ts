import { describe, expect, it } from 'vitest'
import { AGING_BUCKETS, agingBucketFor, daysBetween } from './aging'

describe('AGING_BUCKETS', () => {
  it('cubre la recta sin huecos ni solapes', () => {
    for (let i = 1; i < AGING_BUCKETS.length; i++) {
      const previous = AGING_BUCKETS[i - 1]
      const current = AGING_BUCKETS[i]
      expect(previous?.toDays).not.toBeNull()
      // El tramo siguiente empieza justo en el día después del anterior.
      expect(current?.fromDays).toBe((previous?.toDays as number) + 1)
    }
    expect(AGING_BUCKETS[0]?.fromDays).toBe(0)
    expect(AGING_BUCKETS.at(-1)?.toDays).toBeNull()
  })

  it('parte la escalera de cobro donde se parte (~8 días entre pagos)', () => {
    // Reserva → Cuota 1 → Cuota 2 → Saldo final: un plan completo cierra en
    // torno a un mes, así que el primer tramo "vencido" arranca en 31.
    expect(agingBucketFor(30).key).toBe('plan')
    expect(agingBucketFor(31).key).toBe('vencido')
  })
})

describe('agingBucketFor', () => {
  it('clasifica los bordes de cada tramo', () => {
    expect(agingBucketFor(0).key).toBe('al-dia')
    expect(agingBucketFor(15).key).toBe('al-dia')
    expect(agingBucketFor(16).key).toBe('plan')
    expect(agingBucketFor(30).key).toBe('plan')
    expect(agingBucketFor(31).key).toBe('vencido')
    expect(agingBucketFor(45).key).toBe('vencido')
    expect(agingBucketFor(46).key).toBe('viejo')
    expect(agingBucketFor(900).key).toBe('viejo')
  })

  it('manda una venta con fecha futura al tramo más nuevo, no a un quinto', () => {
    expect(agingBucketFor(-3).key).toBe('al-dia')
  })
})

describe('daysBetween', () => {
  it('cuenta días de calendario', () => {
    expect(daysBetween('2026-08-28', '2026-09-09')).toBe(12)
    expect(daysBetween('2026-09-09', '2026-09-09')).toBe(0)
  })

  it('no se corre por DST ni por la zona del servidor', () => {
    // Cruza el cambio de hora del hemisferio norte (2026-03-08) y el de fin de
    // año: si la resta pasara por horas locales, alguno daría 89/90 o 30/32.
    expect(daysBetween('2026-02-01', '2026-05-02')).toBe(90)
    expect(daysBetween('2025-12-16', '2026-01-15')).toBe(30)
  })

  it('da negativo para una venta con fecha futura', () => {
    expect(daysBetween('2026-09-20', '2026-09-09')).toBe(-11)
  })
})
