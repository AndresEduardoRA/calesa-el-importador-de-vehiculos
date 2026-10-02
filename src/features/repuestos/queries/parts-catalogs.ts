import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { PartsCatalogData, PartsCatalogEntry } from '../types'
import { PARTS_CATALOG_KEYS, type PartsCatalogKey } from '../lib/parts-catalogs'

interface CatalogRow {
  id: string
  name: string
  description: string | null
  sort_order: number
  is_active: boolean
}

function toEntry(row: CatalogRow): PartsCatalogEntry {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    sortOrder: row.sort_order,
    isActive: row.is_active,
  }
}

const COLUMNS = 'id, name, description, sort_order, is_active'

/**
 * Los cinco catálogos completos (activos y desactivados), en el orden de
 * `PARTS_CATALOG_KEYS`. RLS deja leer con `parts.project.read`; sin ella
 * volvería todo vacío, pero el layout ya hizo `notFound()` antes.
 *
 * `canWrite` agrega las referencias de cada valor (RPC con el gate de
 * `parts.catalog.write`): sirve para ocultar «Eliminar» donde la base lo
 * rechazaría. No es el control — `delete_parts_catalog_entry` lo vuelve a
 * comprobar bajo candado.
 */
export async function getPartsCatalogs(
  canWrite: boolean,
): Promise<PartsCatalogData[]> {
  const supabase = await createClient()

  const [conditions, transportModes, types, originCountries, documentTypes] =
    await Promise.all([
      supabase.from('part_conditions').select(COLUMNS),
      supabase.from('part_transport_modes').select(COLUMNS),
      supabase.from('part_types').select(COLUMNS),
      supabase.from('part_origin_countries').select(COLUMNS),
      supabase.from('part_document_types').select(COLUMNS),
    ])

  const rowsByKey: Record<PartsCatalogKey, CatalogRow[] | null> = {
    conditions: conditions.data,
    transport_modes: transportModes.data,
    types: types.data,
    origin_countries: originCountries.data,
    document_types: documentTypes.data,
  }

  const counts = canWrite
    ? await Promise.all(
        PARTS_CATALOG_KEYS.map(async (key) => {
          const { data } = await supabase.rpc(
            'get_parts_catalog_reference_counts',
            { p_catalog: key },
          )
          return Object.fromEntries(
            (data ?? []).map((r) => [r.entry_id, Number(r.reference_count)]),
          ) as Record<string, number>
        }),
      )
    : PARTS_CATALOG_KEYS.map(() => ({}) as Record<string, number>)

  return PARTS_CATALOG_KEYS.map((key, i) => ({
    key,
    entries: (rowsByKey[key] ?? []).map(toEntry),
    referenceCounts: counts[i] ?? {},
  }))
}
