'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ExternalLink } from 'lucide-react'
import { Modal } from '@/components/ui/modal'

interface FobLink {
  label: string
  href: string
  description: string
  embeddable?: boolean
}

const FOB_LINKS: FobLink[] = [
  {
    label: 'Aduana',
    href: 'https://appanf.aduana.gob.bo/bctp-externo/#/bctp-vehiculo',
    description: 'Precios referenciales de vehículo',
    embeddable: true,
  },
  {
    label: 'IAAI',
    href: 'https://www.iaai.com',
    description: 'Subastas de vehículos usados en Estados Unidos',
    embeddable: true,
  },
]

export function FobModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [active, setActive] = useState<FobLink | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [showFallback, setShowFallback] = useState(false)
  const loadedRef = useRef(false)

  // Reinicia el estado cada vez que se cierra el modal (ajustado durante el
  // render para no hacer setState sync dentro de un efecto).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open) {
      setActive(null)
      setLoaded(false)
      setShowFallback(false)
    }
  }

  useEffect(() => {
    if (!open) {
      loadedRef.current = false
    }
  }, [open])

  // Si el iframe no carga en unos segundos, mostramos el respaldo.
  useEffect(() => {
    if (!active) {
      return
    }
    const t = setTimeout(() => {
      if (!loadedRef.current) {
        setShowFallback(true)
      }
    }, 7500)
    return () => clearTimeout(t)
  }, [active])

  function openFrame(link: FobLink) {
    setLoaded(false)
    setShowFallback(false)
    loadedRef.current = false
    setActive(link)
  }

  function backToList() {
    setActive(null)
    setLoaded(false)
    setShowFallback(false)
    loadedRef.current = false
  }

  function handleLoad() {
    loadedRef.current = true
    setLoaded(true)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={active ? active.label : 'Valor Tabla (FOB / MSRP)'}
      size={active ? 'full' : 'sm'}
      noPadding={!!active}
    >
      {active ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Barra superior: volver + abrir en pestaña nueva */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-(--color-line) px-3 py-2">
            <button
              type="button"
              onClick={backToList}
              className="inline-flex items-center gap-1 text-sm text-(--color-ink-soft) transition-colors hover:text-(--color-ink)"
            >
              <ArrowLeft size={14} /> Volver
            </button>
            <a
              href={active.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm font-medium text-(--color-copper) transition-opacity hover:opacity-80"
            >
              Abrir en pestaña nueva <ExternalLink size={14} />
            </a>
          </div>

          {/* Área del iframe */}
          <div className="relative min-h-0 flex-1 bg-(--color-paper)">
            <iframe
              key={active.href}
              src={active.href}
              title={active.label}
              onLoad={handleLoad}
              className="h-full w-full border-0"
            />

            {/* Cargando */}
            {!loaded && !showFallback && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-(--color-paper)">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-(--color-line) border-t-(--color-copper)" />
                <p className="text-xs text-(--color-ink-soft)">Cargando…</p>
              </div>
            )}

            {/* Respaldo si no se pudo incrustar */}
            {showFallback && !loaded && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-(--color-paper) p-6 text-center">
                <p className="text-sm text-(--color-ink)">
                  No se pudo mostrar la página aquí dentro.
                </p>
                <p className="max-w-xs text-xs text-(--color-ink-soft)">
                  El sitio de la Aduana puede bloquear su visualización dentro
                  de otra página. Ábrelo directamente para usarlo.
                </p>
                <a
                  href={active.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-(--color-copper) px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  Abrir página de Aduana <ExternalLink size={14} />
                </a>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-sm text-(--color-ink)">
              El <strong>FOB</strong> (Free On Board) es el valor del vehículo
              en el puerto de origen, sin incluir flete ni seguro.
            </p>
            <p className="text-sm text-(--color-ink)">
              El <strong>MSRP</strong> (Manufacturer&apos;s Suggested Retail
              Price) es el precio de lista del fabricante, usado como referencia
              cuando no hay valor FOB disponible.
            </p>
            <p className="text-xs text-(--color-ink-soft) mt-2">
              Consulte las siguientes fuentes para obtener el valor del
              vehículo:
            </p>
          </div>

          <div className="space-y-2">
            {FOB_LINKS.map((link) =>
              link.embeddable ? (
                <button
                  key={link.label}
                  type="button"
                  onClick={() => openFrame(link)}
                  className="flex w-full items-center justify-between rounded-lg border border-(--color-line) px-4 py-3 text-left transition-colors hover:border-(--color-copper) hover:bg-(--color-copper)/5"
                >
                  <div>
                    <p className="text-sm font-semibold">{link.label}</p>
                    <p className="text-xs text-(--color-ink-soft)">
                      {link.description}
                    </p>
                  </div>
                  <ExternalLink
                    size={14}
                    className="shrink-0 text-(--color-ink-faint)"
                  />
                </button>
              ) : (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-lg border border-(--color-line) px-4 py-3 transition-colors hover:border-(--color-copper) hover:bg-(--color-copper)/5"
                >
                  <div>
                    <p className="text-sm font-semibold">{link.label}</p>
                    <p className="text-xs text-(--color-ink-soft)">
                      {link.description}
                    </p>
                  </div>
                  <ExternalLink
                    size={14}
                    className="shrink-0 text-(--color-ink-faint)"
                  />
                </a>
              ),
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
