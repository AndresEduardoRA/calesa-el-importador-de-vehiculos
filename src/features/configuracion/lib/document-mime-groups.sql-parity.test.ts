import { describe, expect, it } from 'vitest'

import { sqlStorageBucket } from '../../../../test/sql-parity/catalog'
import { MIME_GROUPS } from './document-mime-groups'

/**
 * A6 de `docs/DECISIONES.md` › «Repuestos»: «no se puede ofrecer un formato
 * que el bucket `vehicle-files` rechace». `MIME_GROUPS` es lo que la UI de
 * requisitos ofrece agrupado («PDF», «Imágenes») — esta red lo fija contra
 * `storage.buckets('vehicle-files').allowed_mime_types` del catálogo real,
 * no contra el array literal de la migración que crea los buckets (mismo
 * motivo que el resto de `sql-parity`: el catálogo no se desincroniza con
 * cómo quedó escrito el SQL).
 *
 * No necesita una base de datos levantada: lee el catálogo congelado en
 * `test/sql-parity/schema-snapshot.json`.
 */
describe('MIME_GROUPS coincide con storage.buckets(vehicle-files).allowed_mime_types (A6)', () => {
  it('la unión de los grupos es exactamente la lista del bucket, sin faltantes ni sobrantes', () => {
    const bucket = sqlStorageBucket('vehicle-files')
    const tsAll = MIME_GROUPS.flatMap((g) => g.mimeTypes)

    expect(new Set(tsAll)).toEqual(new Set(bucket.allowedMimeTypes ?? []))
    expect(tsAll).toHaveLength((bucket.allowedMimeTypes ?? []).length)
  })

  it('ningún mime type se repite entre grupos (un formato pertenece a un solo grupo)', () => {
    const tsAll = MIME_GROUPS.flatMap((g) => g.mimeTypes)
    expect(new Set(tsAll).size).toBe(tsAll.length)
  })
})
