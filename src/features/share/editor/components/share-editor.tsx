'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import {
  ArrowLeft,
  ClipboardPaste,
  Copy,
  Download,
  Loader2,
  Redo2,
  Undo2,
} from 'lucide-react'
import { toast } from 'sonner'
import type Konva from 'konva'
import { useCanvasImagesReady } from '../hooks/use-canvas-image'
import { useEditorDoc } from '../hooks/use-editor-doc'
import { useStageSize } from '../hooks/use-stage-size'
import {
  createDoc,
  createLogoNode,
  createPhotoNode,
  createShapeNode,
  createTextNode,
  formatByKey,
  LOGO_SRC,
  parseDoc,
  serializeDoc,
} from '../lib/doc'
import { AddPanel, type AddRequest } from './add-panel'
import { InspectorPanel } from './inspector-panel'
import { LayersPanel } from './layers-panel'
import { UI_LAYER_NAME } from './editor-canvas'
import type { EditorQuote } from '../types'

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
  // Perezoso: el documento inicial se construye una vez, no en cada render.
  const [initialDoc] = useState(() => createDoc(quote))
  const {
    doc,
    canUndo,
    canRedo,
    addNode,
    updateNode,
    removeNode,
    reorderNode,
    replaceDoc,
    undo,
    redo,
  } = useEditorDoc(initialDoc)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const stageRef = useRef<Konva.Stage | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const format = formatByKey(doc.format)
  const stage = useStageSize(containerRef, doc.width, doc.height)
  const selectedNode = doc.nodes.find((n) => n.id === selectedId) ?? null

  // Todas las imágenes que el lienzo va a pintar. Se vigilan para no dejar
  // exportar a medio cargar (el PNG saldría con "Cargando…" dentro).
  const imageSrcs = useMemo(() => {
    const srcs = doc.nodes.filter((n) => n.type === 'photo').map((n) => n.src)
    if (doc.nodes.some((n) => n.type === 'logo')) {
      srcs.push(LOGO_SRC)
    }
    return [...new Set(srcs)]
  }, [doc.nodes])
  const images = useCanvasImagesReady(imageSrcs)

  const handleStageReady = useCallback((instance: Konva.Stage | null) => {
    stageRef.current = instance
  }, [])

  // Suprimir el elemento seleccionado con el teclado, salvo mientras se escribe
  // en un campo del panel.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      if (typing || !selectedId) {
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        removeNode(selectedId)
        setSelectedId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedId, removeNode])

  function handleAdd(request: AddRequest) {
    const node =
      request.kind === 'text'
        ? createTextNode(doc)
        : request.kind === 'logo'
          ? createLogoNode(doc)
          : request.kind === 'shape'
            ? createShapeNode(doc, request.shape)
            : createPhotoNode(doc, request.src)
    addNode(node)
    setSelectedId(node.id)
  }

  /**
   * Rasteriza el lienzo a PNG en la resolución lógica del documento.
   *
   * El `Transformer` vive en su propia capa y se oculta justo antes: si no, las
   * manijas de selección quedarían horneadas en la imagen final. Se hace de
   * forma síncrona (ocultar → exportar → mostrar) para que el usuario no vea
   * parpadear la selección.
   */
  function renderPng(instance: Konva.Stage): string {
    const uiLayer = instance.findOne<Konva.Layer>(`.${UI_LAYER_NAME}`)
    uiLayer?.hide()
    try {
      // El Stage se dibuja a `scale`; `1 / scale` lo devuelve a los px lógicos
      // del documento, así que el PNG sale a 1080×1920 aunque en pantalla mida
      // 300px. Si el canvas estuviera "tainted" por una imagen sin CORS, esta
      // llamada lanzaría y no habría export ninguno.
      return instance.toDataURL({ pixelRatio: 1 / stage.scale })
    } finally {
      uiLayer?.show()
      uiLayer?.batchDraw()
    }
  }

  async function handleDownload() {
    const instance = stageRef.current
    if (!instance || downloading) {
      return
    }
    setDownloading(true)
    try {
      const dataUrl = renderPng(instance)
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

  /** Copia el JSON del documento: la base de "guardar plantilla" (BD) en F3+. */
  async function handleCopyDoc() {
    try {
      await navigator.clipboard.writeText(serializeDoc(doc))
      toast.success('Diseño copiado como JSON')
    } catch {
      toast.error('No se pudo copiar el diseño')
    }
  }

  /** Reconstruye el lienzo desde un JSON pegado — cierra el círculo del round-trip. */
  async function handlePasteDoc() {
    try {
      const raw = await navigator.clipboard.readText()
      const parsed = parseDoc(raw)
      if (!parsed) {
        toast.error('El portapapeles no tiene un diseño válido')
        return
      }
      replaceDoc(parsed)
      setSelectedId(null)
      toast.success('Diseño restaurado')
    } catch {
      toast.error('No se pudo leer el portapapeles')
    }
  }

  // No se exporta a medio cargar: el PNG saldría con el placeholder dentro.
  const canExport = stage.scale > 0 && doc.nodes.length > 0 && images.allReady

  return (
    <div className="flex h-dvh flex-col bg-(--color-paper)">
      <header className="flex shrink-0 items-center gap-2 border-b border-(--color-line) bg-(--color-surface) px-4 py-2.5">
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
            {images.failed.length > 0 && (
              <span className="ml-2 text-(--color-rust)">
                ·{' '}
                {images.failed.length === 1
                  ? 'No se pudo cargar una imagen'
                  : `No se pudieron cargar ${images.failed.length} imágenes`}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          className="btn btn-icon"
          title="Deshacer"
        >
          <Undo2 size={15} />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          className="btn btn-icon"
          title="Rehacer"
        >
          <Redo2 size={15} />
        </button>

        <button
          type="button"
          onClick={handleCopyDoc}
          className="btn btn-icon"
          title="Copiar el diseño como JSON"
        >
          <Copy size={15} />
        </button>
        <button
          type="button"
          onClick={handlePasteDoc}
          className="btn btn-icon"
          title="Restaurar un diseño desde JSON"
        >
          <ClipboardPaste size={15} />
        </button>

        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading || !canExport}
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

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="shrink-0 overflow-y-auto border-b border-(--color-line) bg-(--color-surface) p-4 lg:w-64 lg:border-r lg:border-b-0">
          <AddPanel quote={quote} onAdd={handleAdd} />
        </aside>

        <main className="min-h-0 flex-1 p-4">
          <div
            ref={containerRef}
            className="flex h-full w-full items-center justify-center overflow-hidden"
          >
            <EditorCanvas
              doc={doc}
              scale={stage.scale}
              width={stage.width}
              height={stage.height}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onChangeNode={updateNode}
              onStageReady={handleStageReady}
            />
          </div>
        </main>

        <aside className="shrink-0 space-y-5 overflow-y-auto border-t border-(--color-line) bg-(--color-surface) p-4 lg:w-72 lg:border-t-0 lg:border-l">
          <InspectorPanel
            node={selectedNode}
            onChange={(patch) => {
              if (selectedId) {
                updateNode(selectedId, patch)
              }
            }}
            onRemove={() => {
              if (selectedId) {
                removeNode(selectedId)
                setSelectedId(null)
              }
            }}
          />

          <div>
            <p className="label mb-2">Capas</p>
            <LayersPanel
              nodes={doc.nodes}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onReorder={reorderNode}
            />
          </div>
        </aside>
      </div>
    </div>
  )
}
