'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  auctionLotOf,
  sourceKeyFromUrl,
} from '@/features/vehiculos/lib/source-key'
import { detectPlatformFromUrl } from '@/features/vehiculos/lib/vehicle-auction/platform'
import type {
  TrashBulkCandidates,
  TrashedListing,
  TrashOrigin,
  TrashPreview,
  TrashRestorePreview,
  TrashRestoreResult,
  TrashRootRef,
  TrashVehiclesResult,
  TrashWaitLift,
} from '@/features/vehiculos/lib/trash'
import type { Json } from '@/types/database'

/** `TrashRootRef[]` es JSON válido; TS no lo infiere solo porque la interfaz no lleva un índice de firma. */
function rootsToJson(roots: TrashRootRef[]): Json {
  return roots as unknown as Json
}

/**
 * Las cuatro RPC de la papelera (docs/papelera-vehiculos.md §11 etapa 5),
 * como server actions delgadas: la autorización y los cálculos de negocio
 * viven enteros en SQL (`trash_preview`/`trash_vehicles` recalculan adentro,
 * la UI nunca es la fuente de verdad de los permisos). Acá sólo se traduce
 * el error de Postgres a `{ error }` y se revalida.
 *
 * Un solo revalidatePath para los tres orígenes: `/vehiculos` es el listado
 * de USA y el shell de `/vehiculos/china`, `/vehiculos/oficina` y
 * `/vehiculos/papelera` (todos bajo la misma ruta padre).
 */
const VEHICULOS_PATH = '/vehiculos'

/**
 * Candidatos automáticos de borrado por lotes (docs/papelera-vehiculos.md
 * §9, etapa 8). Sólo lectura: `trash_bulk_candidates` en SQL ya aplica los
 * márgenes de §9, excluye lo restaurado en los últimos 90 días y filtra de
 * nuevo con `_trash_preview` para que nada con un bloqueo o advertencia de
 * §7 pueda colarse. El borrado real sigue yendo por `sendToTrash` con
 * `kind: 'bulk'`.
 */
export async function previewBulkCandidates(
  origin: TrashOrigin,
): Promise<{ ok: true; data: TrashBulkCandidates } | { error: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('trash_bulk_candidates', {
    p_origin: origin,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true, data: data as unknown as TrashBulkCandidates }
}

/**
 * H10: por vehículo USA, las esperas de Repuestos que se apagarían si va a la
 * papelera (`vehicle_trash_wait_preview`, una sola llamada acotada a esos ids).
 * Es información adicional: si la consulta falla —por la razón que sea— devuelve
 * `null` y la vista previa sigue sin ella; el bloqueo o la advertencia real los
 * da `trash_preview`. Sin `parts.project.read` la RPC devuelve vacío.
 */
async function loadWaitLifts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  vehicleIds: string[],
): Promise<Map<string, TrashWaitLift[]> | null> {
  try {
    const { data, error } = await supabase.rpc('vehicle_trash_wait_preview', {
      p_vehicle_ids: vehicleIds,
    })
    if (error) {
      console.warn('vehicle_trash_wait_preview:', error.message)
      return null
    }
    const byVehicle = new Map<string, TrashWaitLift[]>()
    for (const row of data ?? []) {
      const lifts = byVehicle.get(row.vehicle_id) ?? []
      lifts.push({
        stateName: row.state_name,
        waitStateName: row.wait_state_name,
        items: row.items,
      })
      byVehicle.set(row.vehicle_id, lifts)
    }
    return byVehicle
  } catch (e) {
    console.warn('vehicle_trash_wait_preview:', e)
    return null
  }
}

export async function previewTrash(
  roots: TrashRootRef[],
): Promise<{ ok: true; data: TrashPreview } | { error: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('trash_preview', {
    p_roots: rootsToJson(roots),
  })
  if (error) {
    return { error: error.message }
  }
  const preview = data as unknown as TrashPreview

  // H10: sólo un vehículo USA que existe y que se puede mandar (un root bloqueado no
  // se manda: no hay nada que apagar) puede tener repuestos esperándolo.
  const usaIds = preview.roots
    .filter((r) => r.origin === 'usa' && r.exists && r.allowed)
    .map((r) => r.id)
  if (usaIds.length === 0) {
    return { ok: true, data: preview }
  }
  const waitLifts = await loadWaitLifts(supabase, usaIds)
  if (!waitLifts || waitLifts.size === 0) {
    return { ok: true, data: preview }
  }
  return {
    ok: true,
    data: {
      ...preview,
      roots: preview.roots.map((r) => {
        const lifts = r.origin === 'usa' ? waitLifts.get(r.id) : undefined
        return lifts ? { ...r, waitLifts: lifts } : r
      }),
    },
  }
}

export async function sendToTrash(
  roots: TrashRootRef[],
  options: {
    kind?: 'single' | 'bulk'
    note?: string | null
    confirmWarnings?: boolean
    expectedFingerprint?: string | null
  } = {},
): Promise<{ ok: true; data: TrashVehiclesResult } | { error: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('trash_vehicles', {
    p_roots: rootsToJson(roots),
    p_kind: options.kind ?? 'single',
    p_confirm_warnings: options.confirmWarnings ?? false,
    ...(options.note != null ? { p_note: options.note } : {}),
    ...(options.expectedFingerprint != null
      ? { p_expected_fingerprint: options.expectedFingerprint }
      : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(VEHICULOS_PATH)
  revalidatePath(`${VEHICULOS_PATH}/papelera`)
  return { ok: true, data: data as unknown as TrashVehiclesResult }
}

export async function previewTrashRestore(
  batchId: string,
): Promise<{ ok: true; data: TrashRestorePreview } | { error: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('trash_restore_preview', {
    p_batch_id: batchId,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true, data: data as unknown as TrashRestorePreview }
}

export async function restoreTrashBatch(
  batchId: string,
  roots?: TrashRootRef[],
): Promise<{ ok: true; data: TrashRestoreResult } | { error: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('trash_restore', {
    p_batch_id: batchId,
    ...(roots ? { p_roots: rootsToJson(roots) } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(VEHICULOS_PATH)
  revalidatePath(`${VEHICULOS_PATH}/papelera`)
  return { ok: true, data: data as unknown as TrashRestoreResult }
}

/**
 * ¿El lote o la URL pegada en el cotizador USA es un vehículo que está en la
 * papelera? (P4, docs/DECISIONES.md 2026-10-31). Los lookups vivos no lo ven —la
 * RESTRICTIVE de la papelera lo esconde a todos— y sin esto el panel decía «No está
 * en la base todavía» y el alta lo duplicaba.
 *
 * Mismas entradas que `checkExisting` del cotizador: la clave de origen si la URL
 * identifica un listado, y el lote sólo si el número ES un lote (en IAAI la URL trae
 * el itemID, `auctionLotOf`). Lo resuelve `vehicle_trash_lookup` (SECURITY DEFINER,
 * sólo lectura, por índice): a quien puede restaurar —la misma puerta que
 * `trash_restore`— le da el lote y la ficha mínima; a cualquier otro, sólo que existe.
 * Un error se devuelve como error: el cotizador no lo toma por «no está».
 */
export async function lookupTrashedListing(
  lot: string,
  sourceUrl?: string,
): Promise<{ trashed: TrashedListing | null } | { error: string }> {
  const key = sourceKeyFromUrl(sourceUrl)
  const platform = sourceUrl ? detectPlatformFromUrl(sourceUrl) : null
  const auctionLot = auctionLotOf({ lot: lot.trim(), original: sourceUrl })
  if (!key && !auctionLot) {
    return { trashed: null }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('vehicle_trash_lookup', {
    ...(key ? { p_source_key: key } : {}),
    ...(platform ? { p_platform: platform } : {}),
    ...(auctionLot ? { p_lot: auctionLot } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  const row = data?.[0]
  if (!row) {
    return { trashed: null }
  }
  if (!row.can_restore) {
    return { trashed: { canRestore: false } }
  }
  const extra = (row.match_count ?? 1) - 1
  return {
    trashed: {
      canRestore: true,
      batchId: row.batch_id,
      vehicleId: row.vehicle_id,
      name: row.name,
      lot: row.lot,
      imageUrl: row.image_url ?? null,
      ...(extra > 0 ? { extraMatches: extra } : {}),
    },
  }
}
