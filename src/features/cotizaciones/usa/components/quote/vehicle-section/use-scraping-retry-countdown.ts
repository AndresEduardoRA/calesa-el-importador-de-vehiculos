'use client'

import { useEffect, useState } from 'react'
import type { ScrapingStatus } from '@/features/cotizaciones/stores/scraping-store'

/**
 * Cuenta regresiva de 5s para habilitar el reintento tras un error de scraping.
 * Arranca/apaga apenas cambia `scrapingStatus` (ajuste durante el render para
 * evitar el set-state sync dentro del efecto).
 */
export function useScrapingRetryCountdown(scrapingStatus: ScrapingStatus) {
  const [retryCountdown, setRetryCountdown] = useState(0)

  const [prevScrapingStatus, setPrevScrapingStatus] = useState(scrapingStatus)
  if (scrapingStatus !== prevScrapingStatus) {
    setPrevScrapingStatus(scrapingStatus)
    setRetryCountdown(scrapingStatus === 'error' ? 5 : 0)
  }

  useEffect(() => {
    if (scrapingStatus !== 'error') {
      return
    }

    const now = Date.now()

    const interval = setInterval(() => {
      const remaining = Math.max(0, 5 - Math.floor((Date.now() - now) / 1000))

      setRetryCountdown(remaining)

      if (remaining === 0) {
        clearInterval(interval)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [scrapingStatus])

  return retryCountdown
}
