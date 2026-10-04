'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  fetchQuoteChinaUnits,
  type QuoteChinaUnitsData,
} from '../queries/quote-china-units.client'

export interface QuoteChinaUnitsState {
  data: QuoteChinaUnitsData | null
  loading: boolean
  error: string | null
  /** Vuelve a leer (tras crear unidades o cambiar la cantidad). */
  reload: () => void
}

/**
 * Carga lo que el bloque «Unidades China» de una cotización necesita. Apagado (`enabled = false`)
 * no pide nada: las cotizaciones que no son China finales no pagan una consulta.
 */
export function useQuoteChinaUnits(
  quoteId: string,
  enabled: boolean,
  access: { canRead: boolean; canWrite: boolean },
): QuoteChinaUnitsState {
  const [data, setData] = useState<QuoteChinaUnitsData | null>(null)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  const { canRead, canWrite } = access

  useEffect(() => {
    if (!enabled) {
      return
    }
    let canceled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true)
    fetchQuoteChinaUnits(quoteId, { canRead, canWrite })
      .then((next) => {
        if (!canceled) {
          setData(next)
          setError(null)
        }
      })
      .catch((e: unknown) => {
        if (!canceled) {
          setError(
            e instanceof Error
              ? e.message
              : 'No se pudieron leer las unidades.',
          )
        }
      })
      .finally(() => {
        if (!canceled) {
          setLoading(false)
        }
      })
    return () => {
      canceled = true
    }
  }, [quoteId, enabled, canRead, canWrite, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])

  return { data, loading, error, reload }
}
