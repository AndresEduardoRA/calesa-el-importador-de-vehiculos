import { describe, expect, it } from 'vitest'

import {
  documentStatusLabel,
  filesHaveTypes,
  noteBodyProblem,
  toNoteFileInputs,
  type PendingNoteFile,
} from './vehicle-note-view'
import { VEHICLE_NOTE_MAX_BODY } from './vehicle-timeline'

describe('noteBodyProblem', () => {
  it('vacía, o sólo espacios, tabs y saltos de línea: no sirve', () => {
    for (const raw of ['', '   ', '\n\n', ' \t\r\n ']) {
      expect(noteBodyProblem(raw)).toBe('Escribí la nota.')
    }
  })

  it('el tope es VEHICLE_NOTE_MAX_BODY recortado: 2000 sirve, 2001 no', () => {
    expect(VEHICLE_NOTE_MAX_BODY).toBe(2000)
    expect(noteBodyProblem('x'.repeat(2000))).toBeNull()
    expect(noteBodyProblem('x'.repeat(2001))).toBe(
      'La nota admite hasta 2000 caracteres.',
    )
  })

  it('los espacios de alrededor no cuentan para el tope', () => {
    expect(noteBodyProblem(`  ${'x'.repeat(2000)}  `)).toBeNull()
  })

  it('una nota normal sirve', () => {
    expect(noteBodyProblem('Llegó al puerto')).toBeNull()
  })
})

describe('documentStatusLabel', () => {
  it('usa las palabras del cajón Documentos', () => {
    expect(documentStatusLabel('uploaded')).toBe('Por revisar')
    expect(documentStatusLabel('approved')).toBe('Aprobado')
    expect(documentStatusLabel('rejected')).toBe('Rechazado')
    expect(documentStatusLabel('otro')).toBe('otro')
  })
})

describe('archivos elegidos', () => {
  const file = (name: string) => new File(['x'], name)
  const pending = (key: string, documentTypeId: string): PendingNoteFile => ({
    key,
    file: file(`${key}.pdf`),
    documentTypeId,
  })

  it('se puede guardar sólo cuando todos tienen su tipo (sin archivos, también)', () => {
    expect(filesHaveTypes([])).toBe(true)
    expect(filesHaveTypes([pending('a', 't1'), pending('b', '')])).toBe(false)
    expect(filesHaveTypes([pending('a', 't1'), pending('b', 't2')])).toBe(true)
  })

  it('a saveNoteWithFiles le llegan el archivo y su tipo, sin la clave de la lista', () => {
    const a = pending('a', 't1')
    expect(toNoteFileInputs([a])).toEqual([
      { file: a.file, documentTypeId: 't1' },
    ])
  })
})
