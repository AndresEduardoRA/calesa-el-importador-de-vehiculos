import { describe, expect, it } from 'vitest'
import type { PartTransition, PedidoState } from '../types'
import {
  BUCKET_MIME_TYPES,
  MAX_FILE_BYTES,
  buildPartDocumentPath,
  countsTowardRequirement,
  formatCountRange,
  formatFileSize,
  formatProgress,
  formatRequirementCaption,
  isRequirementMet,
  requirementProgress,
  requirementsForNextPhases,
  safeObjectName,
  summarizeItemDocuments,
  validateDocumentFile,
  warnIfOverCap,
  type DocumentRequirement,
  type PartDocument,
} from './item-documents'

const PDF = 'application/pdf'
const JPG = 'image/jpeg'

function req(over: Partial<DocumentRequirement> = {}): DocumentRequirement {
  return {
    stateId: 's2',
    documentTypeId: 't1',
    documentTypeName: 'Factura',
    minFiles: 1,
    maxFiles: null,
    allowedMimeTypes: null,
    isBlocking: true,
    ...over,
  }
}

function doc(over: Partial<PartDocument> = {}): PartDocument {
  return {
    id: 'd1',
    itemId: 'i1',
    documentTypeId: 't1',
    status: 'approved',
    hasFile: true,
    filename: 'a.pdf',
    mimeType: PDF,
    sizeBytes: 100,
    notes: null,
    createdAt: '2026-10-01T00:00:00Z',
    uploadedBy: null,
    reviewedAt: null,
    ...over,
  }
}

const states: PedidoState[] = [
  {
    id: 's1',
    name: 'Comprando',
    color: '#000',
    isActive: true,
    isFinal: false,
    isInitial: true,
    allowsContainerAssignment: true,
  },
  {
    id: 's2',
    name: 'En ruta',
    color: '#000',
    isActive: true,
    isFinal: false,
    isInitial: false,
    allowsContainerAssignment: true,
  },
  {
    id: 's3',
    name: 'Perdido',
    color: '#000',
    isActive: true,
    isFinal: true,
    isInitial: false,
    allowsContainerAssignment: true,
  },
  {
    id: 's4',
    name: 'Viejo',
    color: '#000',
    isActive: false,
    isFinal: false,
    isInitial: false,
    allowsContainerAssignment: true,
  },
]
const transitions: PartTransition[] = [
  { fromStateId: 's1', toStateId: 's2' },
  { fromStateId: 's1', toStateId: 's3' },
  { fromStateId: 's1', toStateId: 's4' },
  { fromStateId: 's2', toStateId: 's3' },
]

describe('la regla (espejo de change_part_item_state)', () => {
  it('cuenta aprobados del tipo pedido; subido, rechazado y pendiente no', () => {
    const r = req()
    expect(countsTowardRequirement(doc(), r)).toBe(true)
    expect(countsTowardRequirement(doc({ status: 'uploaded' }), r)).toBe(false)
    expect(countsTowardRequirement(doc({ status: 'rejected' }), r)).toBe(false)
    expect(countsTowardRequirement(doc({ status: 'pending' }), r)).toBe(false)
    expect(countsTowardRequirement(doc({ documentTypeId: 't2' }), r)).toBe(
      false,
    )
  })

  it('un mime_type nulo cuenta para cualquier lista; uno presente cuenta sólo si está en ella', () => {
    const pdfOnly = req({ allowedMimeTypes: [PDF] })
    expect(countsTowardRequirement(doc({ mimeType: null }), pdfOnly)).toBe(true)
    expect(countsTowardRequirement(doc({ mimeType: PDF }), pdfOnly)).toBe(true)
    expect(countsTowardRequirement(doc({ mimeType: JPG }), pdfOnly)).toBe(false)
    expect(countsTowardRequirement(doc({ mimeType: JPG }), req())).toBe(true)
  })

  it('entre el mínimo y el tope: pasarse del tope también deja el requisito sin cumplir', () => {
    const r = req({ minFiles: 2, maxFiles: 3 })
    const n = (k: number) =>
      Array.from({ length: k }, (_, i) => doc({ id: `d${i}` }))
    expect(isRequirementMet(r, n(1))).toBe(false)
    expect(isRequirementMet(r, n(2))).toBe(true)
    expect(isRequirementMet(r, n(3))).toBe(true)
    const over = requirementProgress(r, n(4))
    expect(over).toMatchObject({ met: false, exceeded: true, approved: 4 })
  })

  it('el progreso dice cuántos faltan, cuántos esperan revisión y cuántos pueden terminar contando', () => {
    const r = req({ minFiles: 3 })
    const p = requirementProgress(r, [
      doc({ id: 'a' }),
      doc({ id: 'b', status: 'uploaded' }),
      doc({ id: 'c', status: 'rejected' }),
      doc({ id: 'd', documentTypeId: 't2' }),
    ])
    expect(p).toMatchObject({
      approved: 1,
      toReview: 1,
      alive: 2,
      missing: 2,
      met: false,
      exceeded: false,
    })
  })
})

describe('lo que pide la próxima fase', () => {
  const requirements = [
    req({ stateId: 's2', documentTypeId: 't1', documentTypeName: 'Factura' }),
    req({
      stateId: 's2',
      documentTypeId: 't2',
      documentTypeName: 'Aduana',
      minFiles: 2,
      maxFiles: 4,
      allowedMimeTypes: [PDF],
    }),
    req({ stateId: 's3', documentTypeId: 't3', documentTypeName: 'Cierre' }),
    req({
      stateId: 's4',
      documentTypeId: 't4',
      documentTypeName: 'De una fase inactiva',
    }),
  ]

  it('agrupa por fase destino alcanzable y activa, y ordena los tipos por nombre', () => {
    const groups = requirementsForNextPhases(
      's1',
      states,
      transitions,
      requirements,
    )
    expect(groups.map((g) => g.state.id)).toEqual(['s2', 's3'])
    expect(groups[0]?.requirements.map((r) => r.documentTypeName)).toEqual([
      'Aduana',
      'Factura',
    ])
  })

  it('una fase sin requisitos de documento no aparece, y desde una final no hay destinos', () => {
    expect(
      requirementsForNextPhases('s2', states, transitions, [requirements[0]!]),
    ).toEqual([])
    expect(
      requirementsForNextPhases('s3', states, transitions, requirements),
    ).toEqual([])
  })

  it('el indicador cuenta sólo los bloqueantes, cada par fase × tipo', () => {
    const groups = requirementsForNextPhases('s1', states, transitions, [
      ...requirements,
      req({
        stateId: 's2',
        documentTypeId: 't9',
        documentTypeName: 'Opcional',
        isBlocking: false,
      }),
    ])
    const none = summarizeItemDocuments([], groups)
    expect(none).toMatchObject({
      required: 3,
      met: 0,
      tone: 'missing',
      total: 0,
    })

    const some = summarizeItemDocuments(
      [
        doc({ id: 'x', documentTypeId: 't1' }),
        doc({ id: 'y', documentTypeId: 't3' }),
      ],
      groups,
    )
    expect(some).toMatchObject({
      required: 3,
      met: 2,
      tone: 'missing',
      total: 2,
    })

    const all = summarizeItemDocuments(
      [
        doc({ id: 'x', documentTypeId: 't1' }),
        doc({ id: 'y', documentTypeId: 't3' }),
        doc({ id: 'z1', documentTypeId: 't2' }),
        doc({ id: 'z2', documentTypeId: 't2' }),
      ],
      groups,
    )
    expect(all).toMatchObject({ required: 3, met: 3, tone: 'ok' })
  })

  it('sin requisitos en la próxima fase el tono es «none» y se cuentan los archivos', () => {
    const s = summarizeItemDocuments(
      [doc(), doc({ id: 'u', status: 'uploaded' })],
      [],
    )
    expect(s).toEqual({
      total: 2,
      toReview: 1,
      required: 0,
      met: 0,
      tone: 'none',
    })
  })
})

describe('los textos', () => {
  it('«PDF · 2 a 4»: el formato de los grupos de la configuración y el rango', () => {
    expect(
      formatRequirementCaption({
        minFiles: 2,
        maxFiles: 4,
        allowedMimeTypes: [PDF],
      }),
    ).toBe('PDF · 2 a 4')
    expect(
      formatRequirementCaption({
        minFiles: 1,
        maxFiles: null,
        allowedMimeTypes: [
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/heic',
          'image/heif',
        ],
      }),
    ).toBe('Imágenes · 1 o más')
    expect(
      formatRequirementCaption({
        minFiles: 2,
        maxFiles: 4,
        allowedMimeTypes: null,
      }),
    ).toBe('2 a 4')
    expect(
      formatRequirementCaption({
        minFiles: 3,
        maxFiles: 3,
        allowedMimeTypes: [PDF],
      }),
    ).toBe('PDF · exactamente 3')
  })

  it('el rango', () => {
    expect(formatCountRange(1, null)).toBe('1 o más')
    expect(formatCountRange(2, 4)).toBe('2 a 4')
    expect(formatCountRange(2, 2)).toBe('exactamente 2')
  })

  it('el progreso, con el aviso de tope', () => {
    const r = req({ minFiles: 2, maxFiles: 3 })
    expect(formatProgress(r, requirementProgress(r, [doc()]))).toBe(
      '1 de 2 aprobados',
    )
    const many = Array.from({ length: 4 }, (_, i) => doc({ id: `d${i}` }))
    expect(formatProgress(r, requirementProgress(r, many))).toBe(
      'Hay 4 aprobados y se admiten hasta 3',
    )
  })

  it('el tamaño', () => {
    expect(formatFileSize(null)).toBe('')
    expect(formatFileSize(500)).toBe('500 B')
    expect(formatFileSize(2048)).toBe('2 KB')
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1,5 MB')
  })
})

describe('validar un archivo antes de subirlo', () => {
  const file = (type: string, size = 1000) => ({ name: 'x', type, size })

  it('formatos del bucket y tope de tamaño', () => {
    expect(validateDocumentFile(file(PDF))).toBeNull()
    expect(validateDocumentFile(file('image/heic'))).toBeNull()
    expect(validateDocumentFile(file('application/zip'))).toMatch(
      /Formato no admitido/,
    )
    expect(validateDocumentFile(file(PDF, MAX_FILE_BYTES + 1))).toMatch(/20 MB/)
    expect(validateDocumentFile(file(PDF, MAX_FILE_BYTES))).toBeNull()
  })

  it('con un requisito, también el formato que pide', () => {
    expect(
      validateDocumentFile(file(JPG), req({ allowedMimeTypes: [PDF] })),
    ).toBe('Este documento pide PDF.')
    expect(
      validateDocumentFile(file(PDF), req({ allowedMimeTypes: [PDF] })),
    ).toBeNull()
    expect(validateDocumentFile(file(JPG), req())).toBeNull()
  })

  it('los formatos del bucket son la unión de los grupos de la configuración', () => {
    expect([...BUCKET_MIME_TYPES].sort()).toEqual(
      [
        'application/pdf',
        'image/heic',
        'image/heif',
        'image/jpeg',
        'image/png',
        'image/webp',
      ].sort(),
    )
  })

  it('avisa —sin impedir— cuando se pasaría del tope', () => {
    const r = req({ maxFiles: 2 })
    expect(warnIfOverCap(r, { alive: 1 }, 1)).toBeNull()
    expect(warnIfOverCap(r, { alive: 2 }, 1)).toMatch(
      /habría 3 y se admiten hasta 2/,
    )
    expect(warnIfOverCap(req(), { alive: 9 }, 3)).toBeNull()
    expect(warnIfOverCap(r, { alive: 9 }, 0)).toBeNull()
  })
})

describe('el nombre del objeto', () => {
  it('parts/{proyecto}/{ítem}/{uuid}-{archivo}: el tercer segmento es el ítem', () => {
    const path = buildPartDocumentPath(
      'p1',
      'i1',
      'Factura Nº 3.PDF',
      'u-u-i-d',
    )
    expect(path).toBe('parts/p1/i1/u-u-i-d-Factura_N_3.pdf')
    expect(path.split('/')[2]).toBe('i1')
    expect(path.startsWith('parts/')).toBe(true)
  })

  it('limpia lo que una clave de Storage rechaza y nunca queda vacío', () => {
    expect(safeObjectName('foto ñandú (1).JPG')).toBe('foto_nandu_1.jpg')
    expect(safeObjectName('../../etc/passwd')).toBe('passwd')
    expect(safeObjectName('C:\\docs\\dui.pdf')).toBe('dui.pdf')
    expect(safeObjectName('///')).toBe('archivo')
    expect(safeObjectName(`${'a'.repeat(200)}.pdf`).length).toBeLessThanOrEqual(
      64,
    )
    expect(safeObjectName('sin-extension')).toBe('sin-extension')
  })
})
