import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { FilterOptionItem } from '@/components/ui/filters/types'
import type { PedidosFilterOptions } from '../lib/pedidos-filters'
import type { PedidoState } from '../types'

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * Las opciones del panel de filtros de `/repuestos`: las fases (ya leídas por la
 * página) y las empresas por propósito —taller, proveedor, transportista— de
 * `parts_contact_options`, la RPC que da sólo id y nombre de empresas
 * compartidas (§3.4: quien trabaja repuestos no lee el directorio). Sin una
 * categoría marcada para el propósito, la RPC devuelve todas las compartidas.
 *
 * Las vías son un catálogo propio (`part_transport_modes`): se ofrecen las
 * activas.
 */
export async function getPedidosFilterOptions(
  states: PedidoState[],
): Promise<PedidosFilterOptions> {
  const supabase = await createClient()
  const [workshops, suppliers, couriers, modes] = await Promise.all([
    contactOptions(supabase, 'taller'),
    contactOptions(supabase, 'proveedor_repuestos'),
    contactOptions(supabase, 'courier'),
    supabase
      .from('part_transport_modes')
      .select('id, name')
      .eq('is_active', true)
      .order('sort_order')
      .order('name'),
  ])

  return {
    states: states.map((s) => ({
      value: s.id,
      label: s.isActive ? s.name : `${s.name} (jubilada)`,
      color: s.color,
    })),
    workshops,
    suppliers,
    couriers,
    modes: (modes.data ?? []).map((m) => ({ value: m.id, label: m.name })),
  }
}

async function contactOptions(
  supabase: Supabase,
  purpose: string,
): Promise<FilterOptionItem[]> {
  const { data } = await supabase.rpc('parts_contact_options', {
    p_purpose: purpose,
  })
  const options = (data as { options?: { id: string; name: string }[] } | null)
    ?.options
  return (options ?? []).map((o) => ({ value: o.id, label: o.name }))
}
