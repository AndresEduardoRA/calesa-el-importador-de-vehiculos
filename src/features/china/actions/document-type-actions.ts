'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanWriteChinaCatalog } from '../queries/china-permissions'
import type { CatalogActionResult } from '../types'

/**
 * Altas, ediciones, orden, desactivación y borrado de los tipos de documento de China
 * (`/china/tipos-de-documento`, C5). Gemela de `repuestos/actions/catalog-actions.ts`, con un solo
 * catálogo.
 *
 * Todas pasan por las RPC `*_china_document_type*` y no por un `insert`/`update` directo, aunque la
 * RLS lo permitiría: las RPC dan el mensaje en castellano (nombre vacío o repetido, valor en uso),
 * dejan la auditoría que una escritura directa no deja, y el borrado cuenta las referencias bajo
 * candado. Doble candado, como el resto de la configuración: el de afuera falla rápido; el de
 * adentro es la RPC (`china.catalog.write`).
 *
 * El nombre vacío se rechaza acá con el mismo texto que la base para no hacer el viaje; el duplicado
 * sólo lo sabe la base (distingue mayúsculas y espacios), y su mensaje llega tal cual.
 */

function revalidateCatalog() {
  revalidatePath('/china/tipos-de-documento')
  // La ficha de una unidad ofrece estos tipos al subir un archivo.
  revalidatePath('/china/unidades/[id]', 'page')
  revalidatePath('/configuracion/flujos')
}

const EMPTY_NAME = 'El nombre no puede estar vacío.'

export async function createDocumentType(
  name: string,
  description?: string,
): Promise<CatalogActionResult> {
  const denied = await denyUnlessCanWriteChinaCatalog()
  if (denied) {
    return { error: denied }
  }
  const trimmed = name.trim()
  if (!trimmed) {
    return { error: EMPTY_NAME }
  }

  const supabase = await createClient()
  const trimmedDescription = description?.trim()
  const { error } = await supabase.rpc('create_china_document_type', {
    p_name: trimmed,
    ...(trimmedDescription ? { p_description: trimmedDescription } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateCatalog()
  return { ok: true }
}

/** Cambia nombre y descripción; una descripción vacía la borra. */
export async function updateDocumentType(
  id: string,
  name: string,
  description: string,
): Promise<CatalogActionResult> {
  const denied = await denyUnlessCanWriteChinaCatalog()
  if (denied) {
    return { error: denied }
  }
  const trimmed = name.trim()
  if (!trimmed) {
    return { error: EMPTY_NAME }
  }

  const supabase = await createClient()
  const trimmedDescription = description.trim()
  const { error } = await supabase.rpc('update_china_document_type', {
    p_id: id,
    p_name: trimmed,
    ...(trimmedDescription ? { p_description: trimmedDescription } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateCatalog()
  return { ok: true }
}

/**
 * Desactivar (`false`) o reactivar (`true`). Un tipo desactivado deja de ofrecerse al subir un archivo
 * nuevo y sigue valiendo para lo que ya lo usa: no pregunta cuántos lo usan porque no rompe a ninguno.
 */
export async function setDocumentTypeActive(
  id: string,
  isActive: boolean,
): Promise<CatalogActionResult> {
  const denied = await denyUnlessCanWriteChinaCatalog()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_china_document_type_active', {
    p_id: id,
    p_is_active: isActive,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateCatalog()
  return { ok: true }
}

/** Mover un tipo: intercambia su `sort_order` con el de su vecino. */
export async function swapDocumentTypeOrder(
  idA: string,
  idB: string,
): Promise<CatalogActionResult> {
  const denied = await denyUnlessCanWriteChinaCatalog()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('swap_china_document_type_sort_order', {
    p_id_a: idA,
    p_id_b: idB,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateCatalog()
  return { ok: true }
}

/** Borra el tipo sólo si nada lo referencia (la base lo decide bajo candado). */
export async function deleteDocumentType(
  id: string,
): Promise<CatalogActionResult> {
  const denied = await denyUnlessCanWriteChinaCatalog()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_china_document_type', {
    p_id: id,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateCatalog()
  return { ok: true }
}
