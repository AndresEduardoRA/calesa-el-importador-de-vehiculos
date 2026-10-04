import 'server-only'

import type { createClient } from '@/lib/supabase/server'
import { unitLabel } from '../lib/unit-label'
import type { UnitForProject } from '../types'
import { readOrdinals } from './china-units'

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * Una unidad China tal como la necesita un proyecto de repuestos que la vincula (C6,
 * docs/flujos-por-origen.md §3.1): el rótulo con su lugar en la venta, el VIN y el cliente. Por la
 * RLS de quien llama: `china.unit.read`, o —ya vinculada— `parts.project.read` (política aditiva,
 * §3.6). `null` si no existe o no se ve (para quien vincula es lo mismo: la base responde igual).
 *
 * Es lo que expone China a propósito para que Repuestos importe (CLAUDE.md, «Dirección de
 * dependencia entre features»): una función puntual de `queries/`, no el barrel.
 */
export async function getUnitForProject(
  supabase: Supabase,
  unitId: string,
): Promise<UnitForProject | null> {
  const { data, error } = await supabase
    .from('china_units')
    .select('id, model_label, vin, client_name, client_phone, quote_id')
    .eq('id', unitId)
    .maybeSingle()
  if (error) {
    throw new Error(`No se pudo leer la unidad: ${error.message}`)
  }
  if (!data) {
    return null
  }
  const ordinals = await readOrdinals(supabase, [data])
  return {
    id: data.id,
    label: unitLabel(data.model_label, ordinals.get(data.id)),
    vin: data.vin,
    clientName: data.client_name,
    clientPhone: data.client_phone,
  }
}
