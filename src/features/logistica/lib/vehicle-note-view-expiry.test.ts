import { describe, expect, it } from 'vitest'
import {
  expiringTypeIds,
  filesMissingExpiry,
  type PendingNoteFile,
} from './vehicle-note-view'

/** Paso 5 de chapería: adjuntar desde el bloc un archivo de un tipo que vence pide «Vence el». */

const file = (
  name: string,
  documentTypeId: string,
  expiresOn: string | null = null,
): PendingNoteFile => ({
  key: name,
  file: new File(['x'], name),
  documentTypeId,
  expiresOn,
})

describe('expiringTypeIds y filesMissingExpiry', () => {
  it('sólo los tipos con modo vencen; sin modo (o sin la columna) no', () => {
    expect([
      ...expiringTypeIds([
        { id: 'seguro', expiry_mode: 'renew' },
        { id: 'poliza', expiry_mode: 'request' },
        { id: 'sat', expiry_mode: null },
        { id: 'viejo' },
      ]),
    ]).toEqual(['seguro', 'poliza'])
  })

  it('nombra los archivos de un tipo que vence sin fecha; los demás no frenan', () => {
    const types = new Set(['seguro'])
    expect(
      filesMissingExpiry(
        [
          file('a.pdf', 'seguro'),
          file('b.pdf', 'seguro', '2027-10-08'),
          file('c.pdf', 'sat'),
          file('d.pdf', ''),
        ],
        types,
      ),
    ).toEqual(['a.pdf'])
  })
})
