'use client'

import { useCallback, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { ArrowLeft, Download, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import type Konva from 'konva'
import { useCanvasImage } from '../hooks/use-canvas-image'
import { useStageSize } from '../hooks/use-stage-size'
import { createDoc, formatByKey } from '../lib/doc'
import type { EditorDoc, EditorQuote } from '../types'

// Konva toca `window` al importarse: el lienzo nunca se renderiza en servidor.
const EditorCanvas = dynamic(
  () => import('./editor-canvas').then((m) => m.EditorCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center text-sm text-(--color-ink-faint)">
        <Loader2 size={16} className="mr-2 animate-spin" /> Cargando lienzo…
      </div>
    ),
  },
)

/**
 * Editor de imágenes de una cotización. Dueño de todo el estado; los hijos son
 * de presentación (mismo patrón que `ShareModal` + `share-modal/*`).
 */
export function ShareEditor({ quote }: { quote: EditorQuote }) {
  // El doc todavía no se muta: editarlo (añadir/mover/redimensionar) llega en F2.
  const [doc] = useState<EditorDoc>(() => createDoc(quote))
  const [downloading, setDownloading] = useState(false)
  const stageRef = useRef<Konva.Stage | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const format = formatByKey(doc.format)
  const stage = useStageSize(containerRef, doc.width, doc.height)

  // Estado de la foto de portada. La caché de `useCanvasImage` es a nivel de
  // módulo, así que pedirla aquí no la descarga otra vez: solo sirve para no
  // dejar exportar un PNG con el placeholder "Cargando…" horneado dentro, que
  // se confundiría con un fallo de CORS.
  const cover = useCanvasImage(quote.photos[0] ?? null)

  const handleStageReady = useCallback((instance: Konva.Stage | null) => {
    stageRef.current = instance
  }, [])

  async function handleDownload() {
    const instance = stageRef.current
    if (!instance || downloading) {
      return
    }
    setDownloading(true)
    try {
      // El Stage se dibuja a `scale`; `1 / scale` lo devuelve a los px lógicos
      // del documento, así que el PNG sale a 1080×1920 aunque en pantalla mida
      // 300px. Si el canvas estuviera "tainted" por una imagen sin CORS, esta
      // llamada lanzaría y no habría export ninguno.
      const dataUrl = instance.toDataURL({ pixelRatio: 1 / stage.scale })
      const name = quote.title.replace(/[/\\?%*:|"<>]/g, '-').trim()
      const link = document.createElement('a')
      link.download = `${name || 'cotizacion'}.png`
      link.href = dataUrl
      link.click()
    } catch {
      toast.error('No se pudo exportar la imagen')
    } finally {
      setDownloading(false)
    }
  }

  // El doc arranca con la primera foto; si la cotización no tiene ninguna, se
  // avisa en vez de mostrar un lienzo vacío sin explicación.
  const hasPhotos = quote.photos.length > 0

  return (
    <div className="flex h-dvh flex-col bg-(--color-paper)">
      <header className="flex shrink-0 items-center gap-3 border-b border-(--color-line) bg-(--color-surface) px-4 py-2.5">
        <Link
          href="/cotizaciones"
          className="btn btn-ghost btn-sm gap-1.5"
          title="Volver a cotizaciones"
        >
          <ArrowLeft size={15} /> Volver
        </Link>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-(--color-ink)">
            {quote.title}
          </p>
          <p className="text-xs text-(--color-ink-faint)">
            {format.label} · {doc.width}×{doc.height} px
            {cover.failed && (
              <span className="ml-2 text-(--color-rust)">
                · No se pudo cargar la foto del vehículo
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          disabled={
            downloading || !hasPhotos || stage.scale <= 0 || !cover.image
          }
          className="btn btn-copper btn-sm gap-1.5"
        >
          {downloading ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Download size={15} />
          )}
          Descargar
        </button>
      </header>

      <main className="min-h-0 flex-1 p-4">
        <div
          ref={containerRef}
          className="flex h-full w-full items-center justify-center overflow-hidden"
        >
          {hasPhotos ? (
            <EditorCanvas
              doc={doc}
              scale={stage.scale}
              width={stage.width}
              height={stage.height}
              onStageReady={handleStageReady}
            />
          ) : (
            <p className="text-sm text-(--color-ink-faint)">
              Esta cotización no tiene fotos del vehículo.
            </p>
          )}
        </div>
      </main>
    </div>
  )
}
