'use client'

import { useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Modal } from '@/components/ui/modal'

interface AuctionSiteModalProps {
  open: boolean
  onClose: () => void
  title: string
  url: string
  siteName: string
}

export function AuctionSiteModal({
  open,
  onClose,
  title,
  url,
  siteName,
}: AuctionSiteModalProps) {
  const [loaded, setLoaded] = useState(false)
  const [showFallback, setShowFallback] = useState(false)
  const loadedRef = useRef(false)

  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open) {
      setLoaded(false)
      setShowFallback(false)
    }
  }

  useEffect(() => {
    if (!open) {
      loadedRef.current = false
    }
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }
    const t = setTimeout(() => {
      if (!loadedRef.current) {
        setShowFallback(true)
      }
    }, 7500)
    return () => clearTimeout(t)
  }, [open])

  function handleLoad() {
    loadedRef.current = true
    setLoaded(true)
  }

  return (
    <Modal open={open} onClose={onClose} title={title} size="full" noPadding>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-end gap-2 border-b border-(--color-line) px-3 py-2">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm font-medium text-(--color-copper) transition-opacity hover:opacity-80"
          >
            Abrir en pestaña nueva <ExternalLink size={14} />
          </a>
        </div>

        <div className="relative min-h-0 flex-1 bg-(--color-paper)">
          <iframe
            key={url}
            src={url}
            title={title}
            onLoad={handleLoad}
            className="h-full w-full border-0"
          />

          {!loaded && !showFallback && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-(--color-paper)">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-(--color-line) border-t-(--color-copper)" />
              <p className="text-xs text-(--color-ink-soft)">Cargando…</p>
            </div>
          )}

          {showFallback && !loaded && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-(--color-paper) p-6 text-center">
              <p className="text-sm text-(--color-ink)">
                No se pudo mostrar la página aquí dentro.
              </p>
              <p className="max-w-xs text-xs text-(--color-ink-soft)">
                {siteName} bloquea su visualización dentro de otra página.
                Ábrelo directamente para usarlo.
              </p>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-(--color-copper) px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              >
                Abrir {siteName} <ExternalLink size={14} />
              </a>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
