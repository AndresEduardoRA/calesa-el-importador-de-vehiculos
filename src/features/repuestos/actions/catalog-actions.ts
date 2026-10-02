'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanWritePartsCatalog } from '../queries/parts-permissions'
import { isPartsCatalogKey } from '../lib/parts-catalogs'
import type { ActionResult } from '../types'

/**
 * Altas, ediciones, orden, desactivación y borrado de los valores de los cinco
 * catálogos de repuestos (`/repuestos/catalogos`).
 *
 * Todas pasan por las RPC `*_parts_catalog_*` y no por un `insert`/`update`
 * directo, aunque la RLS lo permitiría: las RPC dan el mensaje en castellano
 * (nombre vacío o repetido, valor en uso), dejan la auditoría que una
 * escritura directa no deja, y el borrado cuenta las referencias bajo candado.
 * Doble candado, como el resto de la configuración: éste de afuera falla
 * rápido; el de adentro es la RPC.
 *
 * El nombre vacío se rechaza acá con el mismo texto que la base para no hacer
 * el viaje; el duplicado sólo lo sabe la base (distingue mayúsculas y
 * espacios), y su mensaje llega tal cual.
 */

function revalidateParts() {
  revalidatePath('/repuestos/catalogos')
  revalidatePath('/repuestos')
}

const EMPTY_NAME = 'El nombre no puede estar vacío.'
const UNKNOWN_CATALOG = 'Catálogo de repuestos desconocido.'

async function guard(catalog: string): Promise<string | null> {
  if (!isPartsCatalogKey(catalog)) {
    return UNKNOWN_CATALOG
  }
  return denyUnlessCanWritePartsCatalog()
}

export async function createCatalogEntry(
  catalog: string,
  name: string,
  description?: string,
): Promise<ActionResult> {
  const denied = await guard(catalog)
  if (denied) {
    return { error: denied }
  }
  const trimmed = name.trim()
  if (!trimmed) {
    return { error: EMPTY_NAME }
  }

  const supabase = await createClient()
  const trimmedDescription = description?.trim()
  const { error } = await supabase.rpc('create_parts_catalog_entry', {
    p_catalog: catalog,
    p_name: trimmed,
    ...(trimmedDescription ? { p_description: trimmedDescription } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateParts()
  return { ok: true }
}

/** Cambia nombre y descripción; una descripción vacía la borra. */
export async function updateCatalogEntry(
  catalog: string,
  id: string,
  name: string,
  description: string,
): Promise<ActionResult> {
  const denied = await guard(catalog)
  if (denied) {
    return { error: denied }
  }
  const trimmed = name.trim()
  if (!trimmed) {
    return { error: EMPTY_NAME }
  }

  const supabase = await createClient()
  const trimmedDescription = description.trim()
  const { error } = await supabase.rpc('update_parts_catalog_entry', {
    p_catalog: catalog,
    p_id: id,
    p_name: trimmed,
    ...(trimmedDescription ? { p_description: trimmedDescription } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateParts()
  return { ok: true }
}

/**
 * Desactivar (`false`) o reactivar (`true`). Un valor desactivado deja de
 * ofrecerse en los selectores futuros y sigue valiendo para lo que ya lo usa:
 * no pregunta cuántos lo usan porque no rompe a ninguno.
 */
export async function setCatalogEntryActive(
  catalog: string,
  id: string,
  isActive: boolean,
): Promise<ActionResult> {
  const denied = await guard(catalog)
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_parts_catalog_entry_active', {
    p_catalog: catalog,
    p_id: id,
    p_is_active: isActive,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateParts()
  return { ok: true }
}

/** Mover un valor: intercambia su `sort_order` con el de su vecino. */
export async function swapCatalogEntryOrder(
  catalog: string,
  idA: string,
  idB: string,
): Promise<ActionResult> {
  const denied = await guard(catalog)
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('swap_parts_catalog_sort_order', {
    p_catalog: catalog,
    p_id_a: idA,
    p_id_b: idB,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateParts()
  return { ok: true }
}

/** Borra el valor sólo si nada lo referencia (la base lo decide bajo candado). */
export async function deleteCatalogEntry(
  catalog: string,
  id: string,
): Promise<ActionResult> {
  const denied = await guard(catalog)
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_parts_catalog_entry', {
    p_catalog: catalog,
    p_id: id,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateParts()
  return { ok: true }
}
