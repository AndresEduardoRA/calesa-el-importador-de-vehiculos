'use client'

import { useEffect, useState } from 'react'
import { LOGO_SRC } from '../lib/doc'

let cached: Promise<string> | null = null

function loadLogo(): Promise<string> {
  cached ??= fetch(LOGO_SRC)
    .then((r) => r.blob())
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onloadend = () => resolve(reader.result as string)
          reader.onerror = () => reject(new Error('No se pudo leer el logo'))
          reader.readAsDataURL(blob)
        }),
    )
  return cached
}

export interface LogoDataUrl {
  dataUrl: string | null
  /** La carga terminó, con éxito o no. Sin esto no se sabe si aún puede llegar. */
  settled: boolean
}

/**
 * El logo como data URL.
 *
 * La tarjeta de cotización se rasteriza con `html-to-image`, que tiene que
 * resolver cada `<img>` de dentro. Dársela ya en base64 evita depender de que
 * la imagen esté cacheada en el momento exacto de la captura — es el mismo
 * motivo por el que `useCopyVehicle` lo hace así desde siempre.
 *
 * `settled` deja que quien rasteriza espere una sola vez en vez de capturar la
 * tarjeta sin logo y volver a capturarla cuando llega.
 */
export function useLogoDataUrl(): LogoDataUrl {
  const [state, setState] = useState<LogoDataUrl>({
    dataUrl: null,
    settled: false,
  })

  useEffect(() => {
    let cancelled = false
    loadLogo().then(
      (value) => {
        if (!cancelled) {
          setState({ dataUrl: value, settled: true })
        }
      },
      () => {
        // Sin logo la tarjeta sigue siendo válida; no se bloquea nada.
        if (!cancelled) {
          setState({ dataUrl: null, settled: true })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  return state
}
