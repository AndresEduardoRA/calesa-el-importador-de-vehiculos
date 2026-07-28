'use client'

import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { toPng } from 'html-to-image'
import type { QuoteExportData } from '../../quote-export'
import { useLogoDataUrl } from '../hooks/use-logo-data-url'

export interface RasterizedCard {
  dataUrl: string
  width: number
  height: number
}

export function QuoteCardRasterizer({
  data,
  template: Template,
  onReady,
  onError,
}: {
  data: QuoteExportData
  template: React.ComponentType<{ data: QuoteExportData }>
  onReady: (card: RasterizedCard) => void
  onError: () => void
}) {
  const nodeRef = useRef<HTMLDivElement>(null)
  const logo = useLogoDataUrl()

  useEffect(() => {
    // Se captura una sola vez, ya con el logo resuelto (o descartado).
    if (!logo.settled) {
      return
    }

    let cancelled = false
    let raf2 = 0

    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const node = nodeRef.current

        if (!node || node.scrollWidth === 0 || node.scrollHeight === 0) {
          if (!cancelled) {
            onError()
          }
          return
        }

        const width = node.scrollWidth
        const height = node.scrollHeight

        toPng(node, {
          cacheBust: true,
          pixelRatio: 2,
          width,
          height,
        }).then(
          (dataUrl) => {
            if (!cancelled) {
              onReady({ dataUrl, width, height })
            }
          },
          () => {
            if (!cancelled) {
              onError()
            }
          },
        )
      })
    })

    return () => {
      cancelled = true
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
    }
    // `data` viene del servidor y `onReady`/`onError` van envueltos en
    // `useCallback` en el padre: todas las deps son estables, así que el efecto
    // corre una vez.
  }, [data, Template, logo.settled, onReady, onError])

  // Nunca se renderiza en servidor: el padre lo carga con `ssr: false`, así que
  // `document` existe siempre que se llegue hasta aquí.
  return createPortal(
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: -10000,
        pointerEvents: 'none',
        zIndex: -1,
      }}
    >
      <div ref={nodeRef}>
        <Template data={{ ...data, logoUrl: logo.dataUrl }} />
      </div>
    </div>,
    document.body,
  )
}
