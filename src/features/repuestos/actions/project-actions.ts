'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { getUnitForProject } from '@/features/china/queries/unit-for-project'
import { denyUnlessCanWritePartsProject } from '../queries/parts-permissions'
import type { CreateProjectResult } from '../types'

const MAX_TEXT = 200
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface CreateProjectInput {
  /** Un vehículo del inventario, o `null` para un vehículo externo (o una unidad China). */
  vehicleId: string | null
  /** Una unidad China (C6, §3.1), excluyente con `vehicleId`. Sin dato, el proyecto no se vincula a una. */
  chinaUnitId?: string | null
  /** Sólo externos: la etiqueta (obligatoria) y el VIN (opcional). */
  externalLabel: string
  externalVin: string
  clientName: string
  clientPhone: string
  /** El lead del CRM al que se vincula, opcional. */
  leadId: string | null
}

function clean(value: string): string {
  return value.trim().slice(0, MAX_TEXT)
}

/**
 * Crea un proyecto de repuestos (el alta de `/repuestos`): un vehículo del
 * inventario, una unidad China o un vehículo externo, el cliente (dato propio:
 * nombre obligatorio, teléfono opcional) y un lead opcional.
 *
 * **Vehículo del inventario**: se lee por la RLS de quien crea —un vehículo en la
 * papelera o que no puede ver no vuelve— y se copia su foto (`vehicle_label`,
 * `vin`) al proyecto, que es lo que se muestra si después deja de poder leerse
 * (§6.1, §7). **Unidad China** (C6, docs/flujos-por-origen.md §3.1): igual, por la
 * RLS de quien crea (`china.unit.read`); la foto lleva «Unidad 2 de 3» cuando la
 * venta cubre varias, y la base vuelve a exigir poder verla al vincular
 * (`trg_part_projects_china_unit`, 42501). **Externo**: la etiqueta y el VIN que se
 * escriben SON el dato.
 *
 * **El lead**: el selector sólo ofrece los que la persona ve, y la base lo
 * vuelve a exigir (`trg_part_projects_lead_visible`, 42501) con un mensaje que no
 * confirma si el uuid existe; el mensaje llega tal cual. Un vehículo que ya tiene
 * proyecto da el de `trg_part_projects_vehicle_unique` (23505), también legible.
 */
export async function createPartProject(
  input: CreateProjectInput,
): Promise<CreateProjectResult> {
  const denied = await denyUnlessCanWritePartsProject()
  if (denied) {
    return { error: denied }
  }

  const chinaUnitIdInput = input.chinaUnitId ?? null
  if (
    (input.vehicleId != null && !UUID_RE.test(input.vehicleId)) ||
    (chinaUnitIdInput != null && !UUID_RE.test(chinaUnitIdInput)) ||
    (input.leadId != null && !UUID_RE.test(input.leadId))
  ) {
    return { error: 'La selección no es válida. Recargá la página.' }
  }
  if (input.vehicleId != null && chinaUnitIdInput != null) {
    return {
      error:
        'Un proyecto se vincula a un vehículo o a una unidad, no a los dos.',
    }
  }

  const clientName = clean(input.clientName)
  if (!clientName) {
    return { error: 'El nombre del cliente es obligatorio.' }
  }
  const clientPhone = clean(input.clientPhone)

  const supabase = await createClient()
  let vehicleLabel: string
  let vin: string | null
  let vehicleId: string | null = null
  let chinaUnitId: string | null = null

  if (chinaUnitIdInput) {
    const unit = await getUnitForProject(supabase, chinaUnitIdInput)
    if (!unit) {
      return {
        error: 'No encontramos esa unidad: no existe o no tenés acceso a ella.',
      }
    }
    chinaUnitId = unit.id
    vehicleLabel = unit.label
    vin = unit.vin?.trim() || null
  } else if (input.vehicleId) {
    const { data: vehicle } = await supabase
      .from('vehicles')
      .select('id, name, lot, vin')
      .eq('id', input.vehicleId)
      .is('deleted_at', null)
      .maybeSingle()
    if (!vehicle) {
      return {
        error:
          'No encontramos ese vehículo: puede estar en la papelera o no tenés acceso a él.',
      }
    }
    vehicleId = vehicle.id
    vehicleLabel = `${vehicle.name} · ${vehicle.lot}`
    vin = vehicle.vin?.trim() || null
  } else {
    vehicleLabel = clean(input.externalLabel)
    if (!vehicleLabel) {
      return {
        error: 'Escribí la etiqueta del vehículo externo (marca, modelo, año).',
      }
    }
    vin = clean(input.externalVin) || null
  }

  const user = await getSessionUser(supabase)

  const { data, error } = await supabase
    .from('part_projects')
    .insert({
      vehicle_id: vehicleId,
      china_unit_id: chinaUnitId,
      vehicle_label: vehicleLabel,
      vin,
      lead_id: input.leadId,
      client_name: clientName,
      client_phone: clientPhone || null,
      ...(user ? { created_by: user.id, updated_by: user.id } : {}),
    })
    .select('id')
    .single()
  if (error) {
    // Dos altas simultáneas del mismo vehículo: la segunda choca con el índice
    // único (el trigger sólo ve lo ya confirmado) y llega el 23505 crudo.
    if (
      error.code === '23505' &&
      error.message.includes('part_projects_china_unit')
    ) {
      return {
        error:
          'Esa unidad ya tiene un proyecto de repuestos. Cada unidad tiene uno solo: abrí el que existe en vez de crear otro.',
      }
    }
    if (
      error.code === '23505' &&
      error.message.includes('part_projects_vehicle')
    ) {
      return {
        error:
          'Ese vehículo ya tiene un proyecto de repuestos. Cada vehículo tiene uno solo: abrí el que existe en vez de crear otro.',
      }
    }
    return { error: error.message }
  }

  revalidatePath('/repuestos')
  if (chinaUnitId) {
    // La ficha de la unidad muestra su proyecto (la tarjeta «Repuestos»).
    revalidatePath(`/china/unidades/${chinaUnitId}`)
  }
  return { ok: true, id: data.id }
}
