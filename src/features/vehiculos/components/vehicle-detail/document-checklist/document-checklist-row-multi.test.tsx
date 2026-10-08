// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import { MultiDocumentChecklistRow } from './document-checklist-row-multi'

function makeRequirement(
  overrides: Partial<VehicleDocumentRequirement> = {},
): VehicleDocumentRequirement {
  return {
    documentTypeId: 'doc-1',
    documentTypeName: 'Fotos de carga',
    isBlocking: true,
    minFiles: 2,
    maxFiles: 4,
    allowedMimeTypes: null,
    ...overrides,
  }
}

function makeDoc(
  id: string,
  status: string,
  overrides: Partial<VehicleDocumentRow> = {},
): VehicleDocumentRow {
  return {
    id,
    document_type_id: 'doc-1',
    document_type_name: 'Fotos de carga',
    document_type_client_visible_allowed: false,
    status,
    storage_path: `path/${id}`,
    filename: `${id}.pdf`,
    mime_type: 'application/pdf',
    size_bytes: 1024,
    issued_at: null,
    received_at: null,
    expires_on: null,
    document_type_expiry: null,
    reviewed_at: null,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    is_client_visible: false,
    signedUrl: `https://example.test/${id}`,
    ...overrides,
  }
}

describe('MultiDocumentChecklistRow — A6, requisito con varios archivos', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.clearAllMocks()
  })

  function render({
    requirement = makeRequirement(),
    documents = [],
    locked = false,
    canWrite = true,
    onDelete = vi.fn(),
    onReview = vi.fn(),
    onUpload = vi.fn(),
  }: {
    requirement?: VehicleDocumentRequirement
    documents?: VehicleDocumentRow[]
    locked?: boolean
    canWrite?: boolean
    onDelete?: (id: string) => void
    onReview?: (id: string, status: 'approved' | 'rejected') => void
    onUpload?: (documentTypeId: string, file: File) => void
  } = {}) {
    act(() => {
      root.render(
        <MultiDocumentChecklistRow
          requirement={requirement}
          documents={documents}
          locked={locked}
          lockedStateName="En puerto"
          canWrite={canWrite}
          uploadingTypeId={null}
          reviewingId={null}
          deletingId={null}
          onUpload={onUpload}
          onReview={onReview}
          onDelete={onDelete}
        />,
      )
    })
    return { onDelete, onReview, onUpload }
  }

  function buttonByTitle(title: string): HTMLButtonElement {
    const button = container.querySelector<HTMLButtonElement>(
      `button[title="${title}"]`,
    )
    if (!button) {
      throw new Error(`No se encontró un botón con title «${title}»`)
    }
    return button
  }

  it('lista todos los documentos vivos del tipo, no sólo el vigente', () => {
    render({
      documents: [makeDoc('d1', 'approved'), makeDoc('d2', 'uploaded')],
    })
    expect(container.textContent).toContain('d1.pdf')
    expect(container.textContent).toContain('d2.pdf')
  })

  it('muestra el resumen aprobados/mínimo-máximo', () => {
    render({ documents: [makeDoc('d1', 'approved')] })
    expect(container.textContent).toContain('1 de 2-4')
  })

  it('ofrece "Agregar otro" mientras no se llegó al máximo', () => {
    render({ documents: [makeDoc('d1', 'approved')] })
    expect(container.textContent).toContain('Agregar otro')
  })

  it('al llegar al máximo, esconde "Agregar otro" y avisa el tope', () => {
    render({
      documents: [
        makeDoc('d1', 'approved'),
        makeDoc('d2', 'approved'),
        makeDoc('d3', 'approved'),
        makeDoc('d4', 'approved'),
      ],
    })
    expect(container.textContent).not.toContain('Agregar otro')
    expect(container.textContent).toMatch(/máximo de 4 archivos/)
  })

  it('quitar un documento llama a onDelete con su id', () => {
    const { onDelete } = render({ documents: [makeDoc('d1', 'uploaded')] })
    act(() => buttonByTitle('Quitar').click())
    expect(onDelete).toHaveBeenCalledWith('d1')
  })

  it('aprobar/rechazar sólo aparece para documentos "uploaded"', () => {
    render({ documents: [makeDoc('d1', 'approved')] })
    expect(container.querySelector('button[title="Aprobar"]')).toBeNull()
  })

  it('en solo lectura no ofrece aprobar, rechazar, quitar ni subir', () => {
    render({ documents: [makeDoc('d1', 'uploaded')], canWrite: false })
    expect(container.querySelector('button[title="Quitar"]')).toBeNull()
    expect(container.querySelector('button[title="Aprobar"]')).toBeNull()
    expect(container.textContent).not.toContain('Agregar otro')
  })

  it('bloqueado por fase futura: muestra la cantidad/formato esperado sin ofrecer subir', () => {
    render({
      requirement: makeRequirement({ allowedMimeTypes: ['application/pdf'] }),
      locked: true,
    })
    expect(container.textContent).toMatch(/Se pide en En puerto/)
    expect(container.textContent).toMatch(/PDF/)
    expect(container.textContent).not.toContain('Agregar otro')
  })
})
