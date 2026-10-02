/**
 * Formatos que se ofrecen agrupados al restringir un requisito documental
 * («PDF», «Imágenes») — nunca sueltos por mime type, y nunca uno que el
 * bucket `vehicle-files` rechace (docs/repuestos-y-flujos.md §2.4).
 *
 * Copia propia, no importada de `logistica`/`vehiculos`: mismo criterio de
 * CLAUDE.md que ya aplica `vehiculos/queries/vehicle-documents.client.ts`
 * para `MAX_FILE_BYTES`/`ALLOWED_MIME_TYPES`. Fijada contra
 * `storage.buckets('vehicle-files').allowed_mime_types` por
 * `document-mime-groups.sql-parity.test.ts`.
 */
export interface MimeGroup {
  key: 'pdf' | 'images'
  label: string
  mimeTypes: string[]
}

export const MIME_GROUPS: MimeGroup[] = [
  { key: 'pdf', label: 'PDF', mimeTypes: ['application/pdf'] },
  {
    key: 'images',
    label: 'Imágenes',
    mimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
    ],
  },
]

export function mimeTypesForGroups(keys: readonly string[]): string[] {
  return MIME_GROUPS.filter((g) => keys.includes(g.key)).flatMap(
    (g) => g.mimeTypes,
  )
}

const EXTENSIONS_BY_MIME: Record<string, string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'image/heic': ['.heic'],
  'image/heif': ['.heif'],
}

/**
 * El `accept` de un `<input type="file">` para un subconjunto de mime types
 * (el mismo vocabulario de extensiones que ya usa `TypedUploadButton`).
 * `null` cuando `mimes` es `null` (sin restricción: cae al `accept` fijo de
 * siempre).
 */
export function acceptForMimeTypes(mimes: string[] | null): string | null {
  if (mimes == null) {
    return null
  }
  const exts = mimes.flatMap((m) => EXTENSIONS_BY_MIME[m] ?? [])
  return exts.length > 0 ? exts.join(',') : null
}

/**
 * «PDF» · «Imágenes» · «PDF e Imágenes» · `null` si no hay restricción
 * (`mimes == null`) o si no matchea ningún grupo completo (no debería pasar:
 * el trigger de la base ya exige que `allowed_mime_types` sea subconjunto del
 * bucket, y la UI sólo ofrece grupos completos — nunca un mime suelto).
 */
export function formatMimeGroupsLabel(mimes: string[] | null): string | null {
  if (mimes == null) {
    return null
  }
  const matched = MIME_GROUPS.filter((g) =>
    g.mimeTypes.every((m) => mimes.includes(m)),
  )
  return matched.length > 0 ? matched.map((g) => g.label).join(' e ') : null
}
