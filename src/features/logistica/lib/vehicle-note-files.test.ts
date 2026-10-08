import { describe, expect, it } from 'vitest'

import {
  describeNoteFilesOutcome,
  type NoteFilesReport,
} from './vehicle-note-files'

const ok: NoteFilesReport = {
  noteJustSaved: true,
  attached: 2,
  uploadFailures: [],
  linkError: null,
  orphaned: 0,
}

describe('describeNoteFilesOutcome', () => {
  it('sin fallas no hay nada que decir', () => {
    expect(describeNoteFilesOutcome(ok)).toBeNull()
    expect(
      describeNoteFilesOutcome({ ...ok, noteJustSaved: false, attached: 0 }),
    ).toBeNull()
  })

  it('un archivo que falla DESPUÉS de guardar la nota: la nota queda y el error lo dice, con el nombre y el motivo', () => {
    expect(
      describeNoteFilesOutcome({
        ...ok,
        attached: 0,
        uploadFailures: [
          { filename: 'dui.pdf', error: 'El archivo supera los 20MB.' },
        ],
      }),
    ).toBe(
      'La nota se guardó, pero no se pudo subir «dui.pdf» (El archivo supera los 20MB).',
    )
  })

  it('si fallan algunos y otros subieron, dice que los demás quedaron adjuntos', () => {
    expect(
      describeNoteFilesOutcome({
        ...ok,
        attached: 1,
        uploadFailures: [
          { filename: 'a.exe', error: 'Formato no admitido.' },
          { filename: 'b.zip', error: 'Formato no admitido.' },
        ],
      }),
    ).toBe(
      'La nota se guardó, pero no se pudo subir «a.exe» (Formato no admitido); «b.zip» (Formato no admitido). Los demás archivos sí quedaron adjuntos.',
    )
  })

  it('si subieron pero no se pudieron vincular, dice dónde están', () => {
    expect(
      describeNoteFilesOutcome({
        ...ok,
        attached: 0,
        orphaned: 2,
        linkError: 'No tenés permiso para adjuntar documentos.',
      }),
    ).toBe(
      'La nota se guardó, pero 2 archivos se subieron a los documentos del vehículo pero no se pudo adjuntar a la nota: No tenés permiso para adjuntar documentos.',
    )
  })

  it('en singular, y sin «La nota se guardó» cuando la nota ya existía', () => {
    expect(
      describeNoteFilesOutcome({
        noteJustSaved: false,
        attached: 0,
        uploadFailures: [],
        orphaned: 1,
        linkError: 'Alguno de esos documentos ya está adjunto a una nota',
      }),
    ).toBe(
      'Un archivo se subió a los documentos del vehículo pero no se pudo adjuntar a la nota: Alguno de esos documentos ya está adjunto a una nota.',
    )
  })

  it('las dos fallas juntas se cuentan', () => {
    const text = describeNoteFilesOutcome({
      noteJustSaved: true,
      attached: 0,
      uploadFailures: [{ filename: 'x.pdf', error: 'Sin red' }],
      orphaned: 1,
      linkError: 'Sin red',
    })
    expect(text).toContain('no se pudo subir «x.pdf» (Sin red)')
    expect(text).toContain('Además, un archivo se subió')
  })
})
