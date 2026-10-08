// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PendingNoteFile } from '../../lib/vehicle-note-view'
import { NoteFilePicker, type NoteDocumentTypeOption } from './note-file-picker'

/**
 * Adjuntar desde el bloc un archivo de un tipo que vence (paso 5 de «chapería, llegadas y
 * vencimientos»): al elegir el tipo, «Vence el» pasa a obligatorio y se prellena con hoy en La Paz
 * más la vigencia sugerida; sin vigencia, queda vacío y se avisa. Un tipo que no vence sigue con la
 * fecha opcional. Hoy es 2026-10-08 (sólo se falsea `Date`).
 */

vi.mock('@/features/vehiculos/queries/vehicle-documents.client', () => ({
  validateVehicleDocumentFile: () => null,
}))

const TYPES: NoteDocumentTypeOption[] = [
  { id: 'sat', name: 'SAT', expiry_mode: null },
  {
    id: 'seguro',
    name: 'Seguro',
    expiry_mode: 'renew',
    default_validity_days: 365,
    expiry_warn_days: 30,
  },
  { id: 'poliza', name: 'Póliza', expiry_mode: 'request' },
]

let container: HTMLDivElement
let root: Root
const onFiles = vi.fn((_files: PendingNoteFile[]) => undefined)

/** Lo último que el selector le pasó a quien lo monta. */
function latest(): PendingNoteFile[] {
  return onFiles.mock.calls.at(-1)?.[0] ?? []
}

function Harness() {
  const [files, setFiles] = useState<PendingNoteFile[]>([
    {
      key: 'k1',
      file: new File(['x'], 'poliza.pdf', { type: 'application/pdf' }),
      documentTypeId: '',
      expiresOn: null,
    },
  ])
  return (
    <NoteFilePicker
      files={files}
      documentTypes={TYPES}
      disabled={false}
      onChange={(next) => {
        setFiles(next)
        onFiles(next)
      }}
    />
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-08T15:00:00Z'))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<Harness />))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  onFiles.mockClear()
})

async function chooseType(id: string) {
  const select = container.querySelector('select')!
  await act(async () => {
    select.value = id
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('NoteFilePicker — tipos que vencen', () => {
  it('un tipo que vence con vigencia: «Vence el *» prellenado con hoy + 365', async () => {
    await chooseType('seguro')
    expect(container.textContent).toContain('Vence el *')
    expect(latest()[0]?.expiresOn).toBe('2027-10-08')
    expect(container.textContent).not.toContain('Este tipo vence: cargá')
  })

  it('un tipo que vence sin vigencia: obligatorio, vacío y avisado', async () => {
    await chooseType('poliza')
    expect(container.textContent).toContain('Vence el *')
    expect(latest()[0]?.expiresOn).toBeNull()
    expect(container.textContent).toContain(
      'Este tipo vence: cargá «Vence el».',
    )
  })

  it('un tipo que no vence sigue opcional', async () => {
    await chooseType('sat')
    expect(container.textContent).toContain('Vence el (opcional)')
    expect(latest()[0]?.expiresOn).toBeNull()
  })
})
