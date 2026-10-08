import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/features/vehiculos/queries/vehicle-documents.client', () => ({
  uploadVehicleDocument: vi.fn(),
}))
vi.mock('../actions/vehicle-note-actions', () => ({
  addVehicleNote: vi.fn(),
  attachVehicleNoteDocuments: vi.fn(),
  canAttachVehicleNoteDocuments: vi.fn(),
}))

import { uploadVehicleDocument } from '@/features/vehiculos/queries/vehicle-documents.client'
import {
  addVehicleNote,
  attachVehicleNoteDocuments,
  canAttachVehicleNoteDocuments,
} from '../actions/vehicle-note-actions'
import {
  attachFilesToNote,
  saveNoteWithFiles,
} from './vehicle-note-files.client'

const VEHICLE = 'veh-1'
const TYPE = 'type-1'

const file = (name: string) =>
  new File(['x'], name, { type: 'application/pdf' })

beforeEach(() => {
  vi.mocked(uploadVehicleDocument).mockReset()
  vi.mocked(addVehicleNote).mockReset()
  vi.mocked(attachVehicleNoteDocuments).mockReset()
  vi.mocked(canAttachVehicleNoteDocuments).mockReset()
})

describe('saveNoteWithFiles', () => {
  it('sin archivos guarda la nota y no pregunta por permisos de documentos', async () => {
    vi.mocked(addVehicleNote).mockResolvedValue({ ok: true, noteId: 'n1' })

    const res = await saveNoteWithFiles({
      vehicleId: VEHICLE,
      body: 'Hola',
      files: [],
    })

    expect(res).toEqual({ noteId: 'n1', attached: 0, error: null })
    expect(canAttachVehicleNoteDocuments).not.toHaveBeenCalled()
    expect(uploadVehicleDocument).not.toHaveBeenCalled()
  })

  it('sin logistics.document.write y con archivos NO se guarda nada: ni nota ni subidas', async () => {
    vi.mocked(canAttachVehicleNoteDocuments).mockResolvedValue(false)

    const res = await saveNoteWithFiles({
      vehicleId: VEHICLE,
      body: 'Hola',
      files: [{ file: file('a.pdf'), documentTypeId: TYPE }],
    })

    expect(res.noteId).toBeNull()
    expect(res.error).toContain('No tenés permiso para adjuntar documentos')
    expect(addVehicleNote).not.toHaveBeenCalled()
    expect(uploadVehicleDocument).not.toHaveBeenCalled()
  })

  it('si la nota no se guarda, no se sube ningún archivo y llega el motivo', async () => {
    vi.mocked(canAttachVehicleNoteDocuments).mockResolvedValue(true)
    vi.mocked(addVehicleNote).mockResolvedValue({
      error: 'El vehículo no existe o está en la papelera.',
    })

    const res = await saveNoteWithFiles({
      vehicleId: VEHICLE,
      body: 'Hola',
      files: [{ file: file('a.pdf'), documentTypeId: TYPE }],
    })

    expect(res).toEqual({
      noteId: null,
      attached: 0,
      error: 'El vehículo no existe o está en la papelera.',
    })
    expect(uploadVehicleDocument).not.toHaveBeenCalled()
  })

  it('sube cada archivo con su tipo y los vincula a la nota en una sola llamada', async () => {
    vi.mocked(canAttachVehicleNoteDocuments).mockResolvedValue(true)
    vi.mocked(addVehicleNote).mockResolvedValue({ ok: true, noteId: 'n1' })
    vi.mocked(uploadVehicleDocument)
      .mockResolvedValueOnce({ documentId: 'd1' })
      .mockResolvedValueOnce({ documentId: 'd2' })
    vi.mocked(attachVehicleNoteDocuments).mockResolvedValue({ ok: true })

    const a = file('a.pdf')
    const b = file('b.pdf')
    const res = await saveNoteWithFiles({
      vehicleId: VEHICLE,
      body: 'Hola',
      files: [
        { file: a, documentTypeId: 'tipo-a' },
        { file: b, documentTypeId: 'tipo-b' },
      ],
    })

    expect(res).toEqual({ noteId: 'n1', attached: 2, error: null })
    expect(uploadVehicleDocument).toHaveBeenNthCalledWith(1, {
      vehicleId: VEHICLE,
      documentTypeId: 'tipo-a',
      file: a,
    })
    expect(uploadVehicleDocument).toHaveBeenNthCalledWith(2, {
      vehicleId: VEHICLE,
      documentTypeId: 'tipo-b',
      file: b,
    })
    expect(attachVehicleNoteDocuments).toHaveBeenCalledTimes(1)
    expect(attachVehicleNoteDocuments).toHaveBeenCalledWith({
      noteId: 'n1',
      documentIds: ['d1', 'd2'],
    })
  })

  it('el archivo falla DESPUÉS de guardar la nota: la nota queda (hay noteId) y el error lo dice', async () => {
    vi.mocked(canAttachVehicleNoteDocuments).mockResolvedValue(true)
    vi.mocked(addVehicleNote).mockResolvedValue({ ok: true, noteId: 'n1' })
    vi.mocked(uploadVehicleDocument)
      .mockResolvedValueOnce({ error: 'El archivo supera los 20MB.' })
      .mockResolvedValueOnce({ documentId: 'd2' })
    vi.mocked(attachVehicleNoteDocuments).mockResolvedValue({ ok: true })

    const res = await saveNoteWithFiles({
      vehicleId: VEHICLE,
      body: 'Hola',
      files: [
        { file: file('grande.pdf'), documentTypeId: TYPE },
        { file: file('chico.pdf'), documentTypeId: TYPE },
      ],
    })

    expect(res.noteId).toBe('n1')
    expect(res.attached).toBe(1)
    expect(res.error).toBe(
      'La nota se guardó, pero no se pudo subir «grande.pdf» (El archivo supera los 20MB). Los demás archivos sí quedaron adjuntos.',
    )
    // El que sí subió se vincula igual.
    expect(attachVehicleNoteDocuments).toHaveBeenCalledWith({
      noteId: 'n1',
      documentIds: ['d2'],
    })
  })

  it('si NINGÚN archivo subió, no intenta vincular nada', async () => {
    vi.mocked(canAttachVehicleNoteDocuments).mockResolvedValue(true)
    vi.mocked(addVehicleNote).mockResolvedValue({ ok: true, noteId: 'n1' })
    vi.mocked(uploadVehicleDocument).mockResolvedValue({
      error: 'Formato no admitido.',
    })

    const res = await saveNoteWithFiles({
      vehicleId: VEHICLE,
      body: 'Hola',
      files: [{ file: file('a.exe'), documentTypeId: TYPE }],
    })

    expect(res.noteId).toBe('n1')
    expect(res.attached).toBe(0)
    expect(res.error).toContain('«a.exe» (Formato no admitido)')
    expect(attachVehicleNoteDocuments).not.toHaveBeenCalled()
  })

  it('si subieron pero no se pudieron vincular: nada queda adjunto, la nota queda y el error dice dónde están los archivos', async () => {
    vi.mocked(canAttachVehicleNoteDocuments).mockResolvedValue(true)
    vi.mocked(addVehicleNote).mockResolvedValue({ ok: true, noteId: 'n1' })
    vi.mocked(uploadVehicleDocument).mockResolvedValue({ documentId: 'd1' })
    vi.mocked(attachVehicleNoteDocuments).mockResolvedValue({
      error:
        'No se pudo adjuntar: sólo quien escribió la nota puede adjuntarle documentos.',
    })

    const res = await saveNoteWithFiles({
      vehicleId: VEHICLE,
      body: 'Hola',
      files: [{ file: file('a.pdf'), documentTypeId: TYPE }],
    })

    expect(res.noteId).toBe('n1')
    expect(res.attached).toBe(0)
    expect(res.error).toContain(
      'La nota se guardó, pero un archivo se subió a los documentos del vehículo',
    )
  })

  it('un upload que dice ok pero no devuelve el id cuenta como falla', async () => {
    vi.mocked(canAttachVehicleNoteDocuments).mockResolvedValue(true)
    vi.mocked(addVehicleNote).mockResolvedValue({ ok: true, noteId: 'n1' })
    vi.mocked(uploadVehicleDocument).mockResolvedValue({})

    const res = await saveNoteWithFiles({
      vehicleId: VEHICLE,
      body: 'Hola',
      files: [{ file: file('a.pdf'), documentTypeId: TYPE }],
    })

    expect(res.error).toContain('«a.pdf» (No se pudo registrar el documento)')
    expect(attachVehicleNoteDocuments).not.toHaveBeenCalled()
  })
})

describe('attachFilesToNote: a una nota que ya existía', () => {
  it('sin «La nota se guardó» en el error', async () => {
    vi.mocked(uploadVehicleDocument).mockResolvedValue({ error: 'Sin red' })

    const res = await attachFilesToNote({
      vehicleId: VEHICLE,
      noteId: 'n1',
      files: [{ file: file('a.pdf'), documentTypeId: TYPE }],
    })

    expect(res.noteId).toBe('n1')
    expect(res.error).toBe('No se pudo subir «a.pdf» (Sin red).')
  })
})
