import { IMPORT_SOURCE_BADGE, IMPORT_SOURCE_LABEL } from '@/lib/import-source'
import type { ImportSource } from '@/types/database'

/**
 * Tag de origen (USA/China/Oficina), mismo tratamiento visual que ya usa la
 * card de cotización — para que un vehículo se identifique de un vistazo sin
 * tener que abrir ninguna tab del drawer.
 */
export function OriginTag({ source }: { source: ImportSource }) {
  return (
    <span className={`text-[11px] ${IMPORT_SOURCE_BADGE[source] ?? 'badge'}`}>
      {IMPORT_SOURCE_LABEL[source] ?? source}
    </span>
  )
}
