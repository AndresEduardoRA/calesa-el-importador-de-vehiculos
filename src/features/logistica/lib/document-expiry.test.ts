import { describe, expect, it } from 'vitest'

import {
  EXPIRY_WARN_DAYS,
  daysBetween,
  documentExpiryStatus,
  expiredDocumentTypeCount,
  formatExpiryDate,
  inForceDocumentFilter,
  isDocumentInForce,
} from './document-expiry'

const TODAY = '2026-10-08'

describe('isDocumentInForce: el espejo de la línea de la base', () => {
  it('sin fecha cuenta; vence hoy vale todo el día; vence mañana vale; venció ayer no', () => {
    expect(isDocumentInForce(null, TODAY)).toBe(true)
    expect(isDocumentInForce('2026-10-08', TODAY)).toBe(true)
    expect(isDocumentInForce('2026-10-09', TODAY)).toBe(true)
    expect(isDocumentInForce('2026-10-07', TODAY)).toBe(false)
  })

  it('el filtro de PostgREST dice lo mismo', () => {
    expect(inForceDocumentFilter(TODAY)).toBe(
      'expires_on.is.null,expires_on.gte.2026-10-08',
    )
  })
})

describe('documentExpiryStatus', () => {
  it('sin fecha, nada que mostrar', () => {
    expect(documentExpiryStatus(null, TODAY)).toEqual({ kind: 'none' })
  })

  it('lejos: sólo «Vence el …»', () => {
    expect(documentExpiryStatus('2026-12-31', TODAY)).toEqual({
      kind: 'ok',
      expiresOn: '2026-12-31',
      daysLeft: 84,
    })
  })

  it(`a ${EXPIRY_WARN_DAYS} días o menos: «Vence en N d» (0 = vence hoy)`, () => {
    expect(documentExpiryStatus('2026-11-07', TODAY)).toEqual({
      kind: 'soon',
      expiresOn: '2026-11-07',
      daysLeft: 30,
    })
    expect(documentExpiryStatus('2026-11-08', TODAY).kind).toBe('ok')
    expect(documentExpiryStatus('2026-10-08', TODAY)).toEqual({
      kind: 'soon',
      expiresOn: '2026-10-08',
      daysLeft: 0,
    })
  })

  it('pasado: vencido', () => {
    expect(documentExpiryStatus('2026-10-07', TODAY)).toEqual({
      kind: 'expired',
      expiresOn: '2026-10-07',
    })
  })
})

describe('las fechas', () => {
  it('formatExpiryDate: dd/mm/aaaa, sin huso que corra el día', () => {
    expect(formatExpiryDate('2026-11-12')).toBe('12/11/2026')
    expect(formatExpiryDate('2026-10-02')).toBe('02/10/2026')
  })

  it('daysBetween cruza meses y años', () => {
    expect(daysBetween('2026-10-08', '2026-11-08')).toBe(31)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2026-10-08', '2026-10-01')).toBe(-7)
  })
})

describe('expiredDocumentTypeCount: lo que la carátula llama «vencido»', () => {
  const doc = (
    document_type_id: string,
    status: string,
    expires_on: string | null,
  ) => ({ document_type_id, status, expires_on })

  it('cuenta por tipo los aprobados vencidos sin un reemplazo vigente', () => {
    expect(
      expiredDocumentTypeCount(
        [
          doc('seguro', 'approved', '2026-10-01'),
          doc('seguro', 'approved', '2026-09-01'),
          doc('permiso', 'approved', '2026-10-01'),
          doc('permiso', 'approved', '2027-10-01'),
          doc('sat', 'approved', null),
          doc('dui', 'uploaded', '2026-01-01'),
          doc('mic', 'rejected', '2026-01-01'),
        ],
        TODAY,
      ),
    ).toBe(1)
  })

  it('sin fechas, cero', () => {
    expect(
      expiredDocumentTypeCount([doc('seguro', 'approved', null)], TODAY),
    ).toBe(0)
  })
})
