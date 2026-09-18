import 'server-only'

import { createClient } from '@/lib/supabase/server'

export interface TrashBatchSummaryRoot {
  origin: 'usa' | 'china' | 'oficina'
  id: string
  label: string | null
  identity: string | null
  quotes_count: number
}

export interface TrashBatchRow {
  id: string
  kind: 'single' | 'bulk' | 'legacy'
  note: string | null
  status: 'trashed' | 'restored' | 'purged'
  created_at: string
  created_by_name: string | null
  purge_after: string
  restored_at: string | null
  restored_by_name: string | null
  purged_at: string | null
  roots: TrashBatchSummaryRoot[]
}

/**
 * Lotes de la papelera para `/vehiculos/papelera` (docs/papelera-vehiculos.md
 * §11 etapa 5). La RLS de `trash_batches` (etapa 2) ya acota: admin/owner ven
 * todo, un asesor sólo lo suyo — acá no hace falta repetir el filtro de rol.
 *
 * `summary.roots` es la ÚNICA fuente para "qué contiene cada uno": las filas
 * de `vehicles`/`catalog_vehicles`/`office_vehicles` están escondidas por la
 * RESTRICTIVE de la papelera incluso para el admin que las mandó (§0.1), así
 * que no hay from() alternativo que las traiga.
 */
export async function listTrashBatches(): Promise<TrashBatchRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('trash_batches')
    .select(
      `id, kind, note, status, created_at, purge_after, restored_at, purged_at, summary,
       creator:profiles!trash_batches_created_by_fkey(full_name),
       restorer:profiles!trash_batches_restored_by_fkey(full_name)`,
    )
    .order('created_at', { ascending: false })

  if (error || !data) {
    return []
  }

  return data.map((row) => {
    const summary = row.summary as { roots?: TrashBatchSummaryRoot[] } | null
    return {
      id: row.id,
      kind: row.kind as TrashBatchRow['kind'],
      note: row.note,
      status: row.status as TrashBatchRow['status'],
      created_at: row.created_at,
      created_by_name: row.creator?.full_name ?? null,
      purge_after: row.purge_after,
      restored_at: row.restored_at,
      restored_by_name: row.restorer?.full_name ?? null,
      purged_at: row.purged_at,
      roots: summary?.roots ?? [],
    }
  })
}
