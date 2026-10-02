'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isRealIsoDate } from '../lib/item-fields'
import { denyUnlessCanEditParts } from '../queries/parts-permissions'
import type { ActionResult } from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function refresh(projectId: string) {
  revalidatePath('/repuestos')
  revalidatePath(`/repuestos/proyectos/${projectId}`)
}

/**
 * Cierra (archiva) o reabre un proyecto: es `closed_at`. Cerrar no es borrar ni
 * es «completo» (que se deriva de los repuestos): es la decisión de quien lo
 * lleva de dejar de trabajarlo. Con `parts.project.write` (la RLS lo vuelve a
 * exigir).
 */
export async function setPartProjectClosed(input: {
  projectId: string
  closed: boolean
}): Promise<ActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.projectId)) {
    return { error: 'El proyecto no es válido. Recargá la página.' }
  }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from('part_projects')
    .update({
      closed_at: input.closed ? new Date().toISOString() : null,
      ...(user ? { updated_by: user.id } : {}),
    })
    .eq('id', input.projectId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error: 'El proyecto ya no existe o no tenés permiso para editarlo.',
    }
  }
  refresh(input.projectId)
  return { ok: true }
}

/**
 * «Actualizar datos del vehículo»: vuelve a copiar al proyecto la foto del
 * vehículo vinculado (`vehicle_label` = «nombre · lote», `vin`). La foto sólo se
 * muestra cuando el vehículo no se puede leer (papelera, purgado), y puede
 * quedar vieja: esta acción la refresca (§6.1).
 *
 * El vehículo se lee **por la RLS de quien actúa** y sin los de la papelera: si
 * no se puede leer, no hay nada que copiar y se dice por qué (en vez de pisar la
 * foto con nada).
 */
export async function refreshPartProjectVehicle(
  projectId: string,
): Promise<ActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(projectId)) {
    return { error: 'El proyecto no es válido. Recargá la página.' }
  }
  const supabase = await createClient()
  const { data: project } = await supabase
    .from('part_projects')
    .select('vehicle_id')
    .eq('id', projectId)
    .maybeSingle()
  if (!project) {
    return { error: 'El proyecto ya no existe.' }
  }
  if (!project.vehicle_id) {
    return {
      error:
        'Este proyecto no está vinculado a un vehículo del inventario: no hay datos que actualizar.',
    }
  }

  const { data: vehicle } = await supabase
    .from('vehicles')
    .select('name, lot, vin')
    .eq('id', project.vehicle_id)
    .is('deleted_at', null)
    .maybeSingle()
  if (!vehicle) {
    return {
      error:
        'No se puede leer el vehículo: está en la papelera o no tenés acceso a él. Se conservan los datos copiados.',
    }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data, error } = await supabase
    .from('part_projects')
    .update({
      vehicle_label: `${vehicle.name} · ${vehicle.lot}`,
      vin: vehicle.vin?.trim() || null,
      ...(user ? { updated_by: user.id } : {}),
    })
    .eq('id', projectId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return { error: 'No se guardó: no tenés permiso para editar el proyecto.' }
  }
  refresh(projectId)
  return { ok: true }
}

/**
 * La fecha de llegada **cargada a mano** (`vehicle_arrived_on`, §8): sólo para un
 * proyecto cuyo vehículo es externo, se purgó o no se puede leer (papelera). Con
 * un vehículo legible la fecha sale del historial de logística y esta no cuenta:
 * se rechaza en vez de guardar un dato que nada va a leer. `null` la quita. Con
 * `parts.project.write` (la RLS lo vuelve a exigir).
 */
export async function setPartProjectArrivalDate(input: {
  projectId: string
  /** `YYYY-MM-DD`, o `null` para quitarla. */
  arrivedOn: string | null
}): Promise<ActionResult> {
  const denied = await denyUnlessCanEditParts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.projectId)) {
    return { error: 'El proyecto no es válido. Recargá la página.' }
  }
  if (input.arrivedOn !== null && !isRealIsoDate(input.arrivedOn)) {
    return { error: 'Escribí la fecha como dd/mm/aaaa.' }
  }
  const supabase = await createClient()

  const { data: project } = await supabase
    .from('part_projects')
    .select('vehicle_id')
    .eq('id', input.projectId)
    .maybeSingle()
  if (!project) {
    return { error: 'El proyecto ya no existe.' }
  }
  if (project.vehicle_id) {
    const { data: vehicle } = await supabase
      .from('vehicles')
      .select('id')
      .eq('id', project.vehicle_id)
      .is('deleted_at', null)
      .maybeSingle()
    if (vehicle) {
      return {
        error:
          'La fecha de llegada de un vehículo del inventario sale del historial de logística: no se carga a mano.',
      }
    }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data, error } = await supabase
    .from('part_projects')
    .update({
      vehicle_arrived_on: input.arrivedOn,
      ...(user ? { updated_by: user.id } : {}),
    })
    .eq('id', input.projectId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return { error: 'No se guardó: no tenés permiso para editar el proyecto.' }
  }
  refresh(input.projectId)
  return { ok: true }
}
