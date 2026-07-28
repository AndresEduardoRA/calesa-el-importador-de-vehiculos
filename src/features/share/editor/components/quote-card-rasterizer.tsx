'use client'

import { useEffect, useRef, useState } from 'react'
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

  // Esperar a que el componente esté montado antes de renderizar el portal
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!mounted || !logo.settled) {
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
  }, [mounted, data, Template, logo.settled, onReady, onError])

  // Durante SSR y la hidratación inicial no renderizamos nada
  if (!mounted) {
    return null
  }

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
