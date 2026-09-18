'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type {
  TrashPreview,
  TrashRestorePreview,
  TrashRestoreResult,
  TrashRootRef,
  TrashVehiclesResult,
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
  return { ok: true, data: data as unknown as TrashPreview }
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
