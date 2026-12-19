'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/features/auth/lib/auth'
import {
  DEALER_BUCKET,
  dealerPathFromPublicUrl,
} from '@/features/catalogo/lib/dealer-images'
import { blockedDeleteMessage } from '@/features/catalogo/lib/dealer-delete-message'
import {
  invalidDealerPayload,
  type DealerVehiclePayload,
} from '@/features/catalogo/lib/dealer-vehicle-draft'
import { DEALER_VEHICLE_MAX_IMAGES } from '@/features/catalogo/lib/dealer-vehicle-limits'

type ServerClient = Awaited<ReturnType<typeof createClient>>

const CATALOGO_PATH = '/vehiculos'

/**
 * Un UPDATE/DELETE de cero filas sobre una ficha que el editor tenía abierta:
 * la borraron entre medio (la RLS no devuelve error, devuelve nada).
 */
const VEHICLE_GONE =
  'La ficha ya no existe. Cerrá el detalle y recargá la lista.'

/** `{ error }` o `{ ok }`, como las actions de Oficina. `blocked` = el borrado lo frenó una cotización. */
type Result = { ok: true } | { error: string; blocked?: boolean }

// El gating por rol de acá es de UX (`requireRole`); la seguridad real la aplica
// la RLS (dueño y admin, sin bloqueo): `docs/DECISIONES.md` › «Compra dealer USA».

/**
 * Borra del bucket `dealer` SÓLO los objetos que ya no referencia NINGUNA fila.
 * Los objetos se nombran por hash de contenido: dos fichas con la misma foto
 * comparten el objeto, así que borrar sin contar rompería la otra. Quién cuenta
 * es `storage_object_refcount` (capa 3 de `.claude/rules/imagenes.md`). Desconocido no es cero:
 * ante la duda, el objeto se queda.
 */
async function cleanupOrphanDealerObjects(
  supabase: ServerClient,
  urls: string[],
) {
  const seen = new Set<string>()
  for (const url of urls) {
    const path = url ? dealerPathFromPublicUrl(url) : null
    if (!path || seen.has(path)) {
      continue
    }
    seen.add(path)
    const { data: refs, error } = await supabase.rpc(
      'storage_object_refcount',
      { p_bucket: DEALER_BUCKET, p_path: path },
    )
    if (error || typeof refs !== 'number') {
      continue
    }
    if (refs === 0) {
      await supabase.storage.from(DEALER_BUCKET).remove([path])
    }
  }
}

/**
 * Reescribe las fotos de la ficha con `orderedUrls` como orden final (la primera
 * es la portada), **con un diff y no «borrar todo y reinsertar»**: si algo falla
 * a mitad de camino la ficha queda con las fotos que tenía o con las nuevas,
 * nunca con filas que apunten a un objeto que no está. Primero se borran las que
 * se van (el tope de 12 lo cuenta el trigger sobre lo que hay), después se
 * insertan las nuevas y por último se reordenan las que se quedan.
 *
 * Toda URL tiene que ser del bucket `dealer`: la RLS no mira qué dice `url`.
 */
async function syncImages(
  supabase: ServerClient,
  vehicleId: string,
  orderedUrls: string[],
): Promise<string | null> {
  const wanted = [...new Set(orderedUrls.filter(Boolean))]
  if (wanted.length > DEALER_VEHICLE_MAX_IMAGES) {
    return `Una ficha dealer admite hasta ${DEALER_VEHICLE_MAX_IMAGES} fotos.`
  }
  if (wanted.some((u) => dealerPathFromPublicUrl(u) == null)) {
    return 'Una de las fotos no es del almacenamiento de fichas dealer.'
  }

  const { data: current, error: readErr } = await supabase
    .from('dealer_vehicle_images')
    .select('id, url, sort_order')
    .eq('dealer_vehicle_id', vehicleId)
    .limit(DEALER_VEHICLE_MAX_IMAGES + 1)
  if (readErr) {
    return readErr.message
  }
  const byUrl = new Map((current ?? []).map((r) => [r.url, r]))

  const removedRows = (current ?? []).filter((r) => !wanted.includes(r.url))
  if (removedRows.length > 0) {
    const { error } = await supabase
      .from('dealer_vehicle_images')
      .delete()
      .in(
        'id',
        removedRows.map((r) => r.id),
      )
    if (error) {
      return error.message
    }
  }

  const fresh = wanted
    .map((url, idx) => ({ url, idx }))
    .filter(({ url }) => !byUrl.has(url))
  if (fresh.length > 0) {
    const { error } = await supabase.from('dealer_vehicle_images').insert(
      fresh.map(({ url, idx }) => ({
        dealer_vehicle_id: vehicleId,
        url,
        sort_order: idx,
      })),
    )
    if (error) {
      return error.message
    }
  }

  for (const [idx, url] of wanted.entries()) {
    const row = byUrl.get(url)
    if (row && row.sort_order !== idx) {
      const { error } = await supabase
        .from('dealer_vehicle_images')
        .update({ sort_order: idx })
        .eq('id', row.id)
      if (error) {
        return error.message
      }
    }
  }

  await cleanupOrphanDealerObjects(
    supabase,
    removedRows.map((r) => r.url),
  )
  return null
}

function toRow(p: DealerVehiclePayload) {
  return { ...p, title: p.title.trim() }
}

/**
 * Alta. Las fotos ya están subidas (el modal las sube antes, capa 1) y llegan
 * como URL. **Todo o nada**: si las fotos no se pueden asentar, la ficha recién
 * creada se borra y se devuelve el error — la ficha no queda a medias.
 */
export async function createDealerVehicle(
  input: DealerVehiclePayload,
  imageUrls: string[],
): Promise<Result & { id?: string }> {
  const profile = await requireRole('admin', 'owner')
  const invalid = invalidDealerPayload(input)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('dealer_vehicles')
    .insert({ ...toRow(input), created_by: profile.id })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }

  const imgErr = await syncImages(supabase, data.id, imageUrls)
  if (imgErr) {
    await supabase.from('dealer_vehicles').delete().eq('id', data.id)
    return { error: `No se creó la ficha: ${imgErr}` }
  }

  revalidatePath(CATALOGO_PATH)
  return { ok: true, id: data.id }
}

/**
 * Edición de los datos y de las fotos en un solo paso. Si los datos se guardan y
 * las fotos no, la respuesta lo dice (`error`) y la pantalla ya está revalidada:
 * se ve lo que quedó, no lo que se quiso.
 */
export async function updateDealerVehicle(
  id: string,
  input: DealerVehiclePayload,
  imageUrls: string[],
): Promise<Result> {
  const profile = await requireRole('admin', 'owner')
  const invalid = invalidDealerPayload(input)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  // `.select()` + comprobar la fila: sobre una ficha borrada la RLS devuelve CERO
  // filas y sin error; sin el chequeo esto respondía «guardado».
  const { data, error } = await supabase
    .from('dealer_vehicles')
    .update({ ...toRow(input), updated_by: profile.id })
    .eq('id', id)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return { error: VEHICLE_GONE }
  }

  const imgErr = await syncImages(supabase, id, imageUrls)
  revalidatePath(CATALOGO_PATH)
  if (imgErr) {
    return { error: `Los datos se guardaron, pero las fotos no: ${imgErr}` }
  }
  return { ok: true }
}

/** Archivar (`is_active = false`) o desarchivar: sale de «Activas», no se ofrece para elegir, no toca ninguna cotización. */
export async function setDealerVehicleActive(
  id: string,
  active: boolean,
): Promise<Result> {
  const profile = await requireRole('admin', 'owner')
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('dealer_vehicles')
    .update({ is_active: active, updated_by: profile.id })
    .eq('id', id)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return { error: VEHICLE_GONE }
  }
  revalidatePath(CATALOGO_PATH)
  return { ok: true }
}

/**
 * Borrar, sólo sin cotizaciones: la FK `RESTRICT` falla con `23503` y el mensaje
 * dice cuántas y propone archivar. Las URL se leen **antes** del `DELETE` (las
 * imágenes caen por `CASCADE`) y cada objeto pasa por el refcount después
 * (capa 4 de `.claude/rules/imagenes.md`; la ficha no es raíz de la papelera).
 */
export async function deleteDealerVehicle(id: string): Promise<Result> {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { data: imgs } = await supabase
    .from('dealer_vehicle_images')
    .select('url')
    .eq('dealer_vehicle_id', id)
    .limit(DEALER_VEHICLE_MAX_IMAGES + 1)
  const urls = (imgs ?? []).map((r) => r.url)

  const { data, error } = await supabase
    .from('dealer_vehicles')
    .delete()
    .eq('id', id)
    .select('id')
  if (error) {
    if (error.code === '23503') {
      const { count } = await supabase
        .from('quotes')
        .select('id', { count: 'exact' })
        .eq('dealer_vehicle_id', id)
        .limit(0)
      return { error: blockedDeleteMessage(count), blocked: true }
    }
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return { error: VEHICLE_GONE }
  }

  await cleanupOrphanDealerObjects(supabase, urls)
  revalidatePath(CATALOGO_PATH)
  return { ok: true }
}

/**
 * Capa 2: las fotos que el modal ya subió y que no se asentaron (falló otra foto
 * o la ficha). Pasa por el refcount: un objeto que otra ficha usa se queda.
 */
export async function discardDealerUploads(urls: string[]): Promise<void> {
  await requireRole('admin', 'owner')
  const supabase = await createClient()
  await cleanupOrphanDealerObjects(
    supabase,
    urls.slice(0, DEALER_VEHICLE_MAX_IMAGES),
  )
}
