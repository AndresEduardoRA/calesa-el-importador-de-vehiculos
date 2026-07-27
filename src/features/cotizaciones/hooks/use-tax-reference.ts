'use client'

import { useCallback, useEffect, useState } from 'react'
import { fetchTaxReference } from '@/features/cotizaciones/queries/tax-reference.client'
import type { TaxVehicleType, TaxIceBracket } from '@/types/database'

/**
 * Carga las tablas de referencia de impuestos cuando el modal se abre.
 * La query vive en `queries/tax-reference.client`; la presentación en `TaxModal`.
 *
 * `includeInactive` lo activan admin/owner, que editan estas tablas desde el
 * propio modal; `reload` refresca tras cada mutación.
 */
export function useTaxReference(open: boolean, includeInactive = false) {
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
    return fetchTaxReference(includeInactive).then(
      ({ vehicleTypes: vt, iceBrackets: ib }) => {
        setVehicleTypes(vt)
        setIceBrackets(ib)
        setLoading(false)
      },
    )
  }, [includeInactive])

  useEffect(() => {
    if (open) {
      load()
    }
  }, [open, load])

  return { loading, vehicleTypes, iceBrackets, reload: load }
}
