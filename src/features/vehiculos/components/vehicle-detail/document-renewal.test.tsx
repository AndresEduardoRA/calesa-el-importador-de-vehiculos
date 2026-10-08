// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocumentTypeExpiry } from '@/features/logistica/lib/document-expiry'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import type { DocumentType } from '@/types/database'
import { DocumentHistoryPanel } from './document-history-panel'
import { DocumentChecklistPanel } from './document-checklist'
import { DocumentExpiryTag } from './document-expiry-tag'

/**
 * El cajón Documentos con los tipos que vencen (paso 5 de «chapería, llegadas y vencimientos»): la
 * fecha obligatoria y prellenada al subir —en el formulario del historial y en los botones de un
 * gesto del checklist, que esperan en un diálogo—, la fecha obligatoria al aprobar, los badges con la
 * ventana del TIPO, «Vencimiento sin cargar», «Renovar» y «Pedir renovación».
 *
 * Corre el `useVehicleDocuments` de verdad; se mockea la capa que toca la base. Hoy es 2026-10-08 en
 * La Paz (sólo se falsea `Date`).
 */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

const setVehicleDocumentStatus = vi.fn(
  async (..._args: unknown[]) => ({}) as { error?: string },
)
const uploadVehicleDocument = vi.fn(async (_args: unknown) => ({}))

vi.mock('@/features/vehiculos/queries/vehicle-documents.client', () => ({
  uploadVehicleDocument: (args: unknown) => uploadVehicleDocument(args),
  setVehicleDocumentStatus: (...args: unknown[]) =>
    setVehicleDocumentStatus(...args),
  setVehicleDocumentClientVisible: vi.fn(async () => ({})),
  setVehicleDocumentExpiry: vi.fn(async () => ({})),
  deleteVehicleDocument: vi.fn(async () => ({})),
  validateVehicleDocumentFile: () => null,
}))

const fetchDocumentRenewalRecipients = vi.fn(async (_vehicleId: string) => ({
  recipients: [
    { id: 'u-creator', fullName: 'Diego Vargas', isVehicleCreator: true },
    { id: 'u-admin', fullName: 'Laura Quispe', isVehicleCreator: false },
  ],
}))
vi.mock('@/features/vehiculos/queries/document-renewal.client', () => ({
  fetchDocumentRenewalRecipients: (vehicleId: string) =>
    fetchDocumentRenewalRecipients(vehicleId),
}))

const requestDocumentRenewal = vi.fn(
  async (..._args: unknown[]) => ({ ok: true, notified: true }) as const,
)
vi.mock('@/features/vehiculos/actions/document-renewal-actions', () => ({
  requestDocumentRenewal: (...args: unknown[]) =>
    requestDocumentRenewal(...args),
}))

const RENEW: DocumentTypeExpiry = {
  mode: 'renew',
  validityDays: 365,
  warnDays: 30,
}
const REQUEST: DocumentTypeExpiry = {
  mode: 'request',
  validityDays: 180,
  warnDays: 10,
}

function doc(
  id: string,
  overrides: Partial<VehicleDocumentRow> = {},
): VehicleDocumentRow {
  return {
    id,
    document_type_id: 'seguro',
    document_type_name: 'Seguro',
    document_type_client_visible_allowed: false,
    status: 'approved',
    storage_path: `v/${id}.pdf`,
    filename: `${id}.pdf`,
    mime_type: 'application/pdf',
    size_bytes: 10,
    issued_at: null,
    received_at: null,
    expires_on: null,
    document_type_expiry: null,
    reviewed_at: null,
    notes: null,
    created_at: '2026-10-01T12:00:00Z',
    is_client_visible: false,
    signedUrl: `https://files.test/${id}.pdf`,
    ...overrides,
  }
}

function docType(
  id: string,
  name: string,
  expiry: DocumentTypeExpiry | null,
): DocumentType {
  return {
    id,
    name,
    expiry_mode: expiry?.mode ?? null,
    default_validity_days: expiry?.validityDays ?? null,
    expiry_warn_days: expiry?.warnDays ?? null,
  } as DocumentType
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-08T15:00:00Z'))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.clearAllMocks()
})

async function click(el: Element) {
  await act(async () => {
    ;(el as HTMLElement).click()
  })
}

function bodyButton(text: string): HTMLButtonElement {
  const b = [...document.body.querySelectorAll('button')].find(
    (x) => (x.textContent ?? '').trim() === text,
  )
  if (!b) {
    throw new Error(`No hay botón «${text}»`)
  }
  return b
}

async function pickFile(input: HTMLInputElement, name = 'nuevo.pdf') {
  const file = new File(['x'], name, { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  return file
}

describe('los badges con la ventana del tipo', () => {
  function tag(
    expiresOn: string | null,
    typeExpiry: DocumentTypeExpiry | null,
    status = 'approved',
  ) {
    act(() => {
      root.render(
        <DocumentExpiryTag
          expiresOn={expiresOn}
          status={status}
          typeExpiry={typeExpiry}
        />,
      )
    })
    return container
  }

  it('vence en 12 días: con aviso a 30, «Vence en 12 d» (badge-copper); con aviso a 10, sólo la fecha', () => {
    expect(
      tag('2026-10-20', { ...RENEW, warnDays: 30 }).querySelector(
        '.badge-copper',
      )?.textContent,
    ).toBe('Vence en 12 d')
    expect(
      tag('2026-10-20', { ...RENEW, warnDays: 10 }).querySelector(
        '.badge-copper',
      ),
    ).toBeNull()
    expect(container.textContent).toContain('Vence el 20/10/2026')
  })

  it('sin días de aviso, el badge sale sólo el día que vence', () => {
    expect(
      tag('2026-10-09', { ...RENEW, warnDays: null }).querySelector(
        '.badge-copper',
      ),
    ).toBeNull()
    expect(
      tag('2026-10-08', { ...RENEW, warnDays: null }).querySelector(
        '.badge-copper',
      )?.textContent,
    ).toBe('Vence hoy')
  })

  it('un tipo que no vence con fecha cargada sigue con los 30 días del paso 4', () => {
    expect(
      tag('2026-10-20', null).querySelector('.badge-copper')?.textContent,
    ).toBe('Vence en 12 d')
  })

  it('un aprobado de un tipo que vence, sin fecha: «Vencimiento sin cargar», sin badge rojo', () => {
    tag(null, RENEW)
    expect(container.textContent).toBe('Vencimiento sin cargar')
    expect(container.querySelector('.badge-rust')).toBeNull()
    // Uno por revisar no dice nada (todavía no cuenta).
    expect(tag(null, RENEW, 'uploaded').textContent).toBe('')
    // Uno de un tipo que no vence, tampoco.
    expect(tag(null, null).textContent).toBe('')
  })

  it('vencido sigue igual: badge-rust y «no cuenta para pasar de fase»', () => {
    tag('2026-10-07', RENEW)
    expect(container.querySelector('.badge-rust')?.textContent).toBe('Vencido')
    expect(container.textContent).toContain('no cuenta para pasar de fase')
  })
})

describe('DocumentHistoryPanel — subir un tipo que vence', () => {
  function render(
    documents: VehicleDocumentRow[],
    types: DocumentType[] = [
      docType('seguro', 'Seguro', RENEW),
      docType('sat', 'SAT', null),
    ],
  ) {
    act(() => {
      root.render(
        <DocumentHistoryPanel
          vehicleId="v1"
          documents={documents}
          documentTypes={types}
          canWrite
        />,
      )
    })
  }

  function fileInput(): HTMLInputElement {
    return container.querySelector<HTMLInputElement>(
      'input[type="file"][aria-label="Archivo del documento"]',
    )!
  }

  it('«Vence el» es obligatorio y viene prellenado con hoy + la vigencia (sin emisión); sube con esa fecha', async () => {
    render([])
    expect(container.textContent).toContain('Vence el *')
    expect(container.textContent).toContain('Emitido el (opcional)')
    expect(container.textContent).toContain('8 oct 2027')
    expect(container.textContent).toContain('Sugerida: 365 días')
    expect(fileInput().disabled).toBe(false)

    await pickFile(fileInput())
    expect(uploadVehicleDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        documentTypeId: 'seguro',
        expiresOn: '2027-10-08',
      }),
    )
  })

  it('un tipo que no vence sigue con «Vence el (opcional)» y sin la emisión', async () => {
    render([])
    const select = container.querySelector('select')!
    await act(async () => {
      select.value = 'sat'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(container.textContent).toContain('Vence el (opcional)')
    expect(container.textContent).not.toContain('Emitido el')
    expect(fileInput().disabled).toBe(false)
  })

  it('sin vigencia sugerida, la fecha va vacía y no se puede elegir el archivo hasta cargarla', () => {
    render([], [docType('seguro', 'Seguro', { ...RENEW, validityDays: null })])
    expect(container.textContent).toContain(
      'Este tipo vence: cargá «Vence el» para poder subir el archivo.',
    )
    expect(fileInput().disabled).toBe(true)
  })

  it('un aprobado de tipo «Renovar» ofrece «Renovar», que abre la subida con la fecha obligatoria', async () => {
    render([
      doc('viejo', { document_type_expiry: RENEW, expires_on: '2026-10-20' }),
    ])
    const row = [...container.querySelectorAll('tr')].find((r) =>
      (r.textContent ?? '').includes('viejo'),
    )!
    expect(row.querySelector('button[title="Pedir renovación"]')).toBeNull()
    await click(row.querySelector('button[title="Renovar"]')!)
    expect(document.body.textContent).toContain('Renovar documento')
    expect(document.body.textContent).toContain('Vence el *')
    // Sin archivo, no sube.
    await click(bodyButton('Subir'))
    expect(document.body.textContent).toContain('Elegí el archivo.')
    expect(uploadVehicleDocument).not.toHaveBeenCalled()
  })

  it('aprobar uno de un tipo que vence siempre pide la fecha: prellenada desde la emisión', async () => {
    render([
      doc('nuevo', {
        status: 'uploaded',
        document_type_expiry: RENEW,
        issued_at: '2026-09-01',
      }),
    ])
    const row = [...container.querySelectorAll('tr')].find((r) =>
      (r.textContent ?? '').includes('nuevo'),
    )!
    await click(row.querySelector('button[title="Aprobar"]')!)
    expect(document.body.textContent).toContain('Aprobar documento')
    expect(document.body.textContent).toContain('Vence el *')
    expect(document.body.textContent).toContain('1 sep 2027')
    await click(bodyButton('Aprobar'))
    expect(setVehicleDocumentStatus).toHaveBeenCalledWith(
      'nuevo',
      'approved',
      undefined,
      '2027-09-01',
    )
  })

  it('sin vigencia sugerida, «Aprobar» queda deshabilitado hasta cargar la fecha', async () => {
    render([
      doc('nuevo', {
        status: 'uploaded',
        document_type_expiry: { ...RENEW, validityDays: null },
      }),
    ])
    const row = [...container.querySelectorAll('tr')].find((r) =>
      (r.textContent ?? '').includes('nuevo'),
    )!
    await click(row.querySelector('button[title="Aprobar"]')!)
    expect(bodyButton('Aprobar').disabled).toBe(true)
  })
})

describe('Pedir renovación', () => {
  it('desde el historial: elige por defecto a quien registró el vehículo, manda la nota y avisa', async () => {
    act(() => {
      root.render(
        <DocumentHistoryPanel
          vehicleId="v1"
          documents={[
            doc('poliza', {
              document_type_id: 'poliza',
              document_type_name: 'Póliza',
              document_type_expiry: REQUEST,
              expires_on: '2026-11-12',
            }),
          ]}
          documentTypes={[docType('poliza', 'Póliza', REQUEST)]}
          canWrite
        />,
      )
    })
    const row = [...container.querySelectorAll('tr')].find((r) =>
      (r.textContent ?? '').includes('poliza'),
    )!
    expect(row.querySelector('button[title="Renovar"]')).toBeNull()
    await click(row.querySelector('button[title="Pedir renovación"]')!)
    expect(fetchDocumentRenewalRecipients).toHaveBeenCalledWith('v1')
    expect(document.body.textContent).toContain('vence el 12/11/2026')
    const select = [
      ...document.body.querySelectorAll<HTMLSelectElement>('select'),
    ].find((x) => (x.textContent ?? '').includes('Diego Vargas'))!
    expect(select.value).toBe('u-creator')
    expect(select.textContent).toContain('Diego Vargas (registró el vehículo)')
    const note = document.body.querySelector('textarea')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!
      setter.call(note, 'Llamar a la aseguradora')
      note.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(bodyButton('Pedir renovación'))
    expect(requestDocumentRenewal).toHaveBeenCalledWith(
      'v1',
      'poliza',
      'u-creator',
      'Llamar a la aseguradora',
    )
  })

  it('desde el checklist: «Pedir renovación» bajo un aprobado de un tipo de pedir; nada en uno de renovar', async () => {
    const req = (
      id: string,
      name: string,
      expiry: DocumentTypeExpiry,
    ): VehicleDocumentRequirement => ({
      documentTypeId: id,
      documentTypeName: name,
      isBlocking: true,
      minFiles: 1,
      maxFiles: 1,
      allowedMimeTypes: null,
      documentTypeExpiry: expiry,
    })
    const state = { id: 's1', name: 'Puerto', sort_order: 10 }
    act(() => {
      root.render(
        <DocumentChecklistPanel
          vehicleId="v1"
          documents={[
            doc('poliza', {
              document_type_id: 'poliza',
              document_type_name: 'Póliza',
              document_type_expiry: REQUEST,
              expires_on: '2026-11-12',
            }),
            doc('seguro', {
              document_type_expiry: RENEW,
              expires_on: '2027-01-10',
            }),
          ]}
          requirementsByState={{
            s1: [
              req('poliza', 'Póliza', REQUEST),
              req('seguro', 'Seguro', RENEW),
            ],
          }}
          steps={[{ state, status: 'current' } as never]}
          currentState={state as never}
          canWrite
        />,
      )
    })
    const pedir = [...container.querySelectorAll('button')].filter(
      (b) => (b.textContent ?? '').trim() === 'Pedir renovación',
    )
    expect(pedir).toHaveLength(1)
    // El de renovar dice «Renovar» en vez de «Reemplazar».
    expect(container.textContent).toContain('Renovar')
    await click(pedir[0]!)
    expect(document.body.textContent).toContain('A quién se lo pedís')
  })
})

describe('DocumentChecklistPanel — un gesto con un tipo que vence', () => {
  it('«Subir» de un tipo que vence no sube: abre el diálogo con el archivo elegido y la fecha prellenada', async () => {
    const state = { id: 's1', name: 'Puerto', sort_order: 10 }
    act(() => {
      root.render(
        <DocumentChecklistPanel
          vehicleId="v1"
          documents={[]}
          requirementsByState={{
            s1: [
              {
                documentTypeId: 'seguro',
                documentTypeName: 'Seguro',
                isBlocking: true,
                minFiles: 1,
                maxFiles: 1,
                allowedMimeTypes: null,
                documentTypeExpiry: RENEW,
              },
            ],
          }}
          steps={[{ state, status: 'current' } as never]}
          currentState={state as never}
          canWrite
        />,
      )
    })
    const input =
      container.querySelector<HTMLInputElement>('input[type="file"]')!
    await pickFile(input, 'seguro-2026.pdf')
    expect(uploadVehicleDocument).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Subir documento')
    expect(document.body.textContent).toContain('seguro-2026.pdf')
    expect(document.body.textContent).toContain('8 oct 2027')

    await click(bodyButton('Subir'))
    expect(uploadVehicleDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        documentTypeId: 'seguro',
        expiresOn: '2027-10-08',
      }),
    )
  })
})
