import 'server-only'

import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { PedidoState } from '../types'

/**
 * Las fases de repuestos (activas y jubiladas), en el orden del flujo. Las lee
 * quien tenga sesión (`part_states` es de lectura abierta a `authenticated`).
 * `cache()` porque la hoja las pide dos veces en el mismo request: para dibujar
 * la fase de cada ítem y para el filtro y el destino del lote.
 */
export const getPartStates = cache(async (): Promise<PedidoState[]> => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('part_states')
    .select('id, name, color, is_active, is_final, is_initial')
    .order('sort_order')
    .order('name')
    .order('id')
  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    color: s.color,
    isActive: s.is_active,
    isFinal: s.is_final,
    isInitial: s.is_initial,
  }))
})
