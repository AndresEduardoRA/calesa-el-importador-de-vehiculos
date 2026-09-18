'use client'

import { useCallback, useEffect, useState } from 'react'
import { fetchChinaCommissionRates } from '@/features/cotizaciones/queries/china-commission-reference.client'
import type { ChinaCommissionRate } from '@/types/database'

/**
 * Carga la tabla de referencia de comisiones China cuando el modal se abre.
 * La query vive en `queries/china-commission-reference.client`; la
 * presentación en `ChinaCommissionModal`.
 *
 * `includeInactive` lo activan admin/owner, que editan esta tabla desde el
 * propio modal; `reload` refresca tras cada mutación.
 */
export function useChinaCommissionReference(
  open: boolean,
  includeInactive = false,
) {
  const [loading, setLoading] = useState(false)
  const [rates, setRates] = useState<ChinaCommissionRate[]>([])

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
    return fetchChinaCommissionRates(includeInactive).then((data) => {
      setRates(data)
      setLoading(false)
    })
  }, [includeInactive])

  useEffect(() => {
    if (open) {
      load()
    }
  }, [open, load])

  return { loading, rates, reload: load }
}
