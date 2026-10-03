import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { QuoteWarehouseOptions } from '../types'

/** El propósito de categoría de contactos que alimenta la bodega de origen. */
const WAREHOUSE_PURPOSE = 'bodega_eeuu'

interface NameRow {
  id: string
  name: string
}

/**
 * Las bodegas que se pueden elegir como **origen de una cotización**: las compartidas de
 * la categoría con propósito `bodega_eeuu` (`parts_contact_options`: sólo id y nombre,
 * §3.4). Sin categoría marcada caen todas las compartidas y `hasMarkedCategory` es
 * `false`, para el aviso de §3.3.
 *
 * `usedId` es la bodega que la cotización ya guarda: si hoy no figura entre las opciones
 * (cambió de categoría o pasó a privada), se la agrega con su nombre
 * (`parts_contact_names`, que la nombra a quien puede leer cotizaciones) para que el
 * encabezado no muestre un uuid. Si ni así se resuelve —la empresa se borró—, queda sin
 * elegir.
 */
export async function getQuoteWarehouseOptions(
  usedId: string | null,
): Promise<QuoteWarehouseOptions> {
  const supabase = await createClient()
  const { data } = await supabase.rpc('parts_contact_options', {
    p_purpose: WAREHOUSE_PURPOSE,
  })
  const result = data as {
    options?: NameRow[]
    hasMarkedCategory?: boolean
  } | null
  const options = (result?.options ?? []).map((o) => ({
    value: o.id,
    label: o.name,
  }))

  if (usedId != null && !options.some((o) => o.value === usedId)) {
    const { data: names } = await supabase.rpc('parts_contact_names', {
      p_ids: [usedId],
    })
    const used = ((names ?? []) as NameRow[]).find((n) => n.id === usedId)
    if (used) {
      options.push({ value: used.id, label: used.name })
    }
  }

  return {
    options,
    hasMarkedCategory: result?.hasMarkedCategory === true,
  }
}
