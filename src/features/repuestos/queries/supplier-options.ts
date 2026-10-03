import 'server-only'

import type { createClient } from '@/lib/supabase/server'
import type { SelectOption } from '../types'

type Supabase = Awaited<ReturnType<typeof createClient>>

/** El propósito de categoría de contactos que alimenta el selector de proveedor. */
const SUPPLIER_PURPOSE = 'proveedor_repuestos'

interface NameRow {
  id: string
  name: string
}

/**
 * Las empresas que se pueden elegir como **proveedor de una compra**: las
 * compartidas de la categoría con propósito `proveedor_repuestos`
 * (`parts_contact_options`: sólo id y nombre, nunca teléfono, email ni notas,
 * §3.4). No depende de las compras que se leen, así que las queries la piden **en
 * paralelo** con ellas.
 */
export async function readSupplierList(
  supabase: Supabase,
): Promise<SelectOption[]> {
  const { data } = await supabase.rpc('parts_contact_options', {
    p_purpose: SUPPLIER_PURPOSE,
  })
  return ((data as { options?: NameRow[] } | null)?.options ?? []).map((o) => ({
    value: o.id,
    label: o.name,
  }))
}

/**
 * Suma a la lista el nombre de las empresas que una compra ya usa aunque hoy no
 * estén en ella (pasaron a privadas o cambiaron de categoría): una celda no puede
 * mostrar un uuid. `parts_contact_names` nombra al proveedor de una compra
 * únicamente a quien tiene `parts.cost.read`, y está acotada a los ids que se le
 * pasan (los de la página). Sin ninguno que falte no hace ninguna llamada.
 */
export async function withUsedSuppliers(
  supabase: Supabase,
  base: SelectOption[],
  usedIds: readonly string[],
): Promise<SelectOption[]> {
  const listed = new Set(base.map((o) => o.value))
  const missing = [...new Set(usedIds)].filter((id) => !listed.has(id))
  if (missing.length === 0) {
    return base
  }

  const { data: names } = await supabase.rpc('parts_contact_names', {
    p_ids: missing,
  })
  const extra = ((names ?? []) as NameRow[]).map((n) => ({
    value: n.id,
    label: n.name,
  }))
  return [...base, ...extra]
}
