import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'
import type { DocumentTypeCatalog } from '../types'

/**
 * El catálogo propio de tipos de documento de China (C5, decisión #6 de §14) completo —activos y
 * desactivados—. La RLS deja leer con `china.unit.read`.
 *
 * `canWrite` agrega las referencias de cada valor (RPC con el gate de `china.catalog.write`): sirve
 * para ocultar «Eliminar» donde la base lo rechazaría. No es el control —`delete_china_document_type`
 * lo vuelve a comprobar bajo candado—. Un fallo al leer **lanza**: un catálogo vacío porque la
 * lectura falló se leería como «no hay ningún tipo».
 */
export async function getDocumentTypeCatalog(
  canWrite: boolean,
): Promise<DocumentTypeCatalog> {
  const supabase = await createClient()

  const [rows, counts] = await Promise.all([
    readWithRetry('china_document_types', () =>
      supabase
        .from('china_document_types')
        .select('id, name, description, sort_order, is_active'),
    ),
    canWrite
      ? readWithRetry('get_china_document_type_reference_counts', () =>
          supabase.rpc('get_china_document_type_reference_counts'),
        )
      : Promise.resolve(null),
  ])

  return {
    entries: (rows ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      sortOrder: r.sort_order,
      isActive: r.is_active,
    })),
    referenceCounts: Object.fromEntries(
      (counts ?? []).map((r) => [r.entry_id, Number(r.reference_count)]),
    ),
  }
}
