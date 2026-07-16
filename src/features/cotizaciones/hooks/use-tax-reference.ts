'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { TaxVehicleType, TaxIceBracket } from '@/types/database'

/**
 * Carga las tablas de referencia de impuestos (`tax_vehicle_types` +
 * `tax_ice_brackets`) cuando el modal se abre. La presentación vive en
 * `TaxModal`.
 */
export function useTaxReference(open: boolean) {
  const [loading, setLoading] = useState(false)
  const [vehicleTypes, setVehicleTypes] = useState<TaxVehicleType[]>([])
  const [iceBrackets, setIceBrackets] = useState<TaxIceBracket[]>([])

  // Al abrir, entra en estado de carga de inmediato (durante el render);
  // el efecto de abajo sólo dispara el fetch y aplica el resultado async.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setLoading(true)
    }
  }

  const load = useCallback(() => {
    const supabase = createClient()
    Promise.all([
      supabase
        .from('tax_vehicle_types')
        .select('*')
        .eq('is_active', true)
        .order('sort_order')
        .returns<TaxVehicleType[]>(),
      supabase
        .from('tax_ice_brackets')
        .select('*')
        .eq('is_active', true)
        .order('sort_order')
        .returns<TaxIceBracket[]>(),
    ]).then(([vt, ib]) => {
      setVehicleTypes(vt.data ?? [])
      setIceBrackets(ib.data ?? [])
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    if (open) {
      load()
    }
  }, [open, load])

  return { loading, vehicleTypes, iceBrackets }
}
