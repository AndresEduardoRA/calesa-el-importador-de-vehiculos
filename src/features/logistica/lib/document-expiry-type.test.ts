import { describe, expect, it } from 'vitest'
import {
  addDays,
  documentExpiryStatus,
  documentTypeExpiry,
  documentTypeInfoMap,
  documentWriteError,
  latestApprovedExpiry,
  suggestedExpiry,
  validateUploadExpiry,
  warnWindowDays,
} from './document-expiry'

/** Paso 5 de «chapería, llegadas y vencimientos»: lo que el catálogo dice de un tipo que vence. */

const TODAY = '2026-10-08'

describe('documentTypeExpiry', () => {
  it('las tres columnas del catálogo; sin modo (o con uno que no existe), el tipo no vence', () => {
    expect(
      documentTypeExpiry({
        expiry_mode: 'request',
        default_validity_days: 180,
        expiry_warn_days: 10,
      }),
    ).toEqual({ mode: 'request', validityDays: 180, warnDays: 10 })
    expect(
      documentTypeExpiry({
        expiry_mode: null,
        default_validity_days: null,
        expiry_warn_days: null,
      }),
    ).toBeNull()
    expect(
      documentTypeExpiry({
        expiry_mode: 'otro',
        default_validity_days: null,
        expiry_warn_days: null,
      }),
    ).toBeNull()
    expect(documentTypeExpiry(undefined)).toBeNull()
  })
})

describe('warnWindowDays y documentExpiryStatus', () => {
  it('la ventana es la del tipo; sin días, 0 (sólo el día que vence); sin tipo que vence, los 30 del paso 4', () => {
    expect(
      warnWindowDays({ mode: 'renew', validityDays: null, warnDays: 10 }),
    ).toBe(10)
    expect(
      warnWindowDays({ mode: 'renew', validityDays: null, warnDays: null }),
    ).toBe(0)
    expect(warnWindowDays(null)).toBe(30)
  })

  it('«soon» se mide contra la ventana pasada', () => {
    expect(documentExpiryStatus('2026-10-20', TODAY, 10).kind).toBe('ok')
    expect(documentExpiryStatus('2026-10-18', TODAY, 10)).toEqual({
      kind: 'soon',
      expiresOn: '2026-10-18',
      daysLeft: 10,
    })
    expect(documentExpiryStatus('2026-10-08', TODAY, 0).kind).toBe('soon')
    expect(documentExpiryStatus('2026-10-09', TODAY, 0).kind).toBe('ok')
  })
})

describe('suggestedExpiry', () => {
  it('desde la emisión o, sin emisión, desde hoy en La Paz; sin vigencia, nada', () => {
    expect(suggestedExpiry('2026-09-01', 365, TODAY)).toBe('2027-09-01')
    expect(suggestedExpiry(null, 365, TODAY)).toBe('2027-10-08')
    expect(suggestedExpiry(null, 30, '2026-12-15')).toBe('2027-01-14')
    expect(suggestedExpiry('2026-09-01', null, TODAY)).toBeNull()
  })

  it('addDays cruza meses y años bisiestos sin huso', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('documentTypeInfoMap', () => {
  it('el catálogo manda; los requisitos y los documentos completan los que falten (un tipo jubilado)', () => {
    const map = documentTypeInfoMap({
      documentTypes: [
        {
          id: 'seguro',
          name: 'Seguro',
          expiry_mode: 'renew',
          default_validity_days: 365,
          expiry_warn_days: 30,
        },
      ],
      requirements: [
        {
          documentTypeId: 'seguro',
          documentTypeName: 'Otro nombre',
          documentTypeExpiry: null,
        },
        {
          documentTypeId: 'poliza',
          documentTypeName: 'Póliza',
          documentTypeExpiry: {
            mode: 'request',
            validityDays: null,
            warnDays: 5,
          },
        },
      ],
      documents: [
        {
          document_type_id: 'viejo',
          document_type_name: 'Viejo',
          document_type_expiry: null,
        },
      ],
    })
    expect(map.get('seguro')).toEqual({
      name: 'Seguro',
      expiry: { mode: 'renew', validityDays: 365, warnDays: 30 },
    })
    expect(map.get('poliza')?.expiry?.mode).toBe('request')
    expect(map.get('viejo')).toEqual({ name: 'Viejo', expiry: null })
  })
})

describe('latestApprovedExpiry', () => {
  it('la mayor fecha entre los aprobados del tipo: la que leen los avisos', () => {
    const docs = [
      { document_type_id: 'p', status: 'approved', expires_on: '2026-11-12' },
      { document_type_id: 'p', status: 'approved', expires_on: '2027-11-12' },
      { document_type_id: 'p', status: 'uploaded', expires_on: '2028-01-01' },
      { document_type_id: 'p', status: 'approved', expires_on: null },
      { document_type_id: 'q', status: 'approved', expires_on: '2029-01-01' },
    ]
    expect(latestApprovedExpiry(docs, 'p')).toBe('2027-11-12')
    expect(latestApprovedExpiry(docs, 'z')).toBeNull()
  })
})

describe('validateUploadExpiry: lo que piden las tres subidas de un tipo que vence', () => {
  it('sin «Vence el», pide la fecha', () => {
    expect(validateUploadExpiry(null, null)).toBe(
      'Cargá la fecha de vencimiento: este tipo de documento vence.',
    )
    expect(validateUploadExpiry('', '2026-10-01')).toBe(
      'Cargá la fecha de vencimiento: este tipo de documento vence.',
    )
  })

  it('un vencimiento anterior a la emisión no pasa; el mismo día, sí', () => {
    expect(validateUploadExpiry('2026-09-30', '2026-10-01')).toBe(
      'El vencimiento no puede ser anterior a la fecha de emisión.',
    )
    expect(validateUploadExpiry('2026-10-01', '2026-10-01')).toBeNull()
  })

  it('un vencimiento ya pasado se acepta (se sube el papel que se tiene)', () => {
    expect(validateUploadExpiry('2020-01-01', null)).toBeNull()
  })
})

describe('documentWriteError', () => {
  it('traduce el CHECK de la fecha y deja pasar cualquier otro error', () => {
    expect(
      documentWriteError(
        'new row violates check constraint "vehicle_documents_expires_on_check"',
      ),
    ).toBe(
      'El vencimiento no puede ser anterior a la fecha de emisión del documento.',
    )
    expect(documentWriteError('permission denied')).toBe('permission denied')
  })
})
