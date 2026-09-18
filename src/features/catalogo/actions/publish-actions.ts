'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  recalculateChinaVehiclePublicPrice,
  recalculateOfficeVehiclePublicPrice,
} from '@/features/cotizaciones/public-price-actions'
import type { PublishResult } from '@/components/ui/publish-to-web/types'

/**
 * Publicar / despublicar una ficha de China o de Oficina en
 * `elimportadordevehiculos.com`.
 *
 * **Acciones angostas, no un campo más del editor.** `updateVehicle`
 * (China) y `updateOfficeVehicle` (Oficina) mandan la ficha entera: meter
 * `is_public` ahí haría que corregir el kilometraje republicara —o
 * despublicara— el vehículo de rebote, con un formulario que se abrió minutos
 * antes. El precedente del repo para esto es `updateOfficeVehiclePrice`: una
 * action por concern, acotada a sus columnas.
 *
 * **El `.select()` + comprobar la fila no es decorativo.** Las dos políticas
 * de escritura (`"catalog_vehicles: admin/owner gestionar"`,
 * `"office_vehicles: admin/owner gestionar"`) son `FOR ALL` con
 * `get_my_role() IN ('admin','owner')`, y las de lectura son `USING (true)`.
 * Un `UPDATE` rechazado por RLS no devuelve error: devuelve cero filas. Sin
 * este chequeo, alguien que pasó `checkAdminOrOwner()` pero cuyo rol cambió
 * entre medio vería «Publicado» sin que nada se hubiera publicado — y creería
 * que su vehículo está en internet.
 *
 * El aviso al sitio para que tire su caché no sale de acá: lo dispara
 * `notify_web_content_revalidate()` por trigger de sentencia sobre las dos
 * tablas (`20260917110000_web_revalidate_vehiculos.sql`). Así también cubre
 * las escrituras que no pasan por esta pantalla.
 */

const CATALOGO_PATH = '/vehiculos'

const RLS_REJECTED =
  'No se pudo guardar: no tenés permiso para publicar este vehículo, o la ficha ya no existe o está en la papelera.'

export interface CatalogPublishPatch {
  is_public?: boolean
  public_highlight?: boolean
  public_price_usd?: number | null
  public_price_note?: string | null
}

/** `office_vehicles` no tiene `public_price_usd`: su precio público es
 *  `price_usd`, que ya edita el editor de precio de la ficha. */
export interface OfficePublishPatch {
  is_public?: boolean
  public_highlight?: boolean
}

function invalidPublicPrice(usd: number | null | undefined): string | null {
  if (usd == null) {
    return null
  }
  if (!Number.isFinite(usd) || usd < 0) {
    return 'El precio público tiene que ser un número no negativo.'
  }
  return null
}

export async function setCatalogVehiclePublishing(
  id: string,
  patch: CatalogPublishPatch,
): Promise<PublishResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const invalid = invalidPublicPrice(patch.public_price_usd)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // La condición es `!== undefined`, no la verdad del valor: `is_public:
  // false` y `public_price_usd: null` son escrituras reales (despublicar,
  // borrar el override) y tienen que viajar.
  const { data, error } = await supabase
    .from('catalog_vehicles')
    .update({
      ...(patch.is_public !== undefined ? { is_public: patch.is_public } : {}),
      ...(patch.public_highlight !== undefined
        ? { public_highlight: patch.public_highlight }
        : {}),
      ...(patch.public_price_usd !== undefined
        ? { public_price_usd: patch.public_price_usd }
        : {}),
      ...(patch.public_price_note !== undefined
        ? { public_price_note: patch.public_price_note }
        : {}),
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: RLS_REJECTED }
  }

  await recalculateChinaVehiclePublicPrice(id)
  revalidatePath(CATALOGO_PATH)
  revalidatePath(`/vehiculos/china/${id}`)
  return { ok: true }
}

export async function setOfficeVehiclePublishing(
  id: string,
  patch: OfficePublishPatch,
): Promise<PublishResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from('office_vehicles')
    .update({
      ...(patch.is_public !== undefined ? { is_public: patch.is_public } : {}),
      ...(patch.public_highlight !== undefined
        ? { public_highlight: patch.public_highlight }
        : {}),
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: RLS_REJECTED }
  }

  await recalculateOfficeVehiclePublicPrice(id)
  revalidatePath(CATALOGO_PATH)
  revalidatePath(`/vehiculos/oficina/${id}`)
  return { ok: true }
}
