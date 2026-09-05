'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertTriangle,
  ArrowLeft,
  Copy,
  Download,
  Loader2,
  Redo2,
  Undo2,
} from 'lucide-react'
import { toast } from 'sonner'
import type Konva from 'konva'
import { DEFAULT_YARD_TZ } from '@/lib/dates'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createTemplate,
  deleteTemplate,
  renameTemplate,
  type TemplateActionResult,
} from '../actions/template-actions'
import { useCanvasImage, useCanvasImagesReady } from '../hooks/use-canvas-image'
import { useEditorDoc } from '../hooks/use-editor-doc'
import { useStageSize } from '../hooks/use-stage-size'
import { EFFECT_PRESETS } from '../lib/assets'
import { buildAuctionText } from '../lib/auction-text'
import { createBaseTemplate, createBlankDoc } from '../lib/base-template'
import {
  createAuctionTextNode,
  createLogoNode,
  createPhotoNode,
  createQuoteCardNode,
  createShapeNode,
  createTextNode,
  formatByKey,
  LOGO_SRC,
  nodeId,
  parseDoc,
  reformatDoc,
  serializeDoc,
} from '../lib/doc'
import { isEditableTarget, resolveKeydownAction } from '../lib/keyboard'
import {
  centeredPosition,
  clampZoom,
  wheelZoom,
  zoomFloor,
  ZOOM_STEP_FACTOR,
} from '../lib/zoom'
import { AddPanel, type AddRequest } from './add-panel'
import { KeyboardHintBanner, SelectionInfoPill } from './canvas-overlays'
import { CanvasToolbar, type AlignEdge } from './canvas-toolbar'
import { DocumentPanel } from './document-panel'
import { EditorMobileSheet, type MobilePanel } from './editor-mobile-sheet'
import { InspectorPanel } from './inspector-panel'
import { LayersPanel } from './layers-panel'
import type { RasterizedCard } from './quote-card-rasterizer'
import { SaveTemplateModal } from './save-template-modal'
import { TemplatesPanel } from './templates-panel'
import { TextComposer } from './text-composer'
import { UI_LAYER_NAME } from './editor-canvas'
import { ZoomControls } from './zoom-controls'
import type { ShareZoneKey } from '../../share'
import type { QuoteExportData } from '../../quote-export'
import type { ShareableQuote } from '../../quote-share'
import type {
  EditorDoc,
  EditorNode,
  EditorQuote,
  ShareTemplate,
  ShareTemplateVisibility,
} from '../types'
import { ThemeToggle } from '@/components/layout/theme-toggle'

// El rasterizador monta la tarjeta en un portal sobre `document.body`, que no
// existe en servidor. Cargarlo con `ssr: false` es más limpio que un guard de
// "ya monté" con estado, que además dispara el aviso de set-state-in-effect.
const QuoteCardRasterizer = dynamic(
  () => import('./quote-card-rasterizer').then((m) => m.QuoteCardRasterizer),
  { ssr: false },
)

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
export function ShareEditor({
  quote,
  shareQuote,
  advisorName,
  exportData,
  exportTemplate,
  templates,
  currentUserId,
}: {
  quote: EditorQuote
  /** La misma cotización en la forma que consume el redactor de texto. */
  shareQuote: ShareableQuote
  advisorName: string | null
  exportData: QuoteExportData
  /** La tarjeta concreta (USA o China), ya resuelta por `import_source`. */
  exportTemplate: React.ComponentType<{ data: QuoteExportData }>
  /** Plantillas guardadas que RLS ya deja ver (propias + compartidas). */
  templates: ShareTemplate[]
  currentUserId: string
}) {
  const router = useRouter()
  const [tab, setTab] = useState<'lienzo' | 'texto'>('lienzo')
  // Perezoso: el documento inicial se construye una vez, no en cada render.
  const [initialDoc] = useState(() => createBaseTemplate(quote))
  const {
    doc,
    canUndo,
    canRedo,
    addNode,
    updateNode,
    removeNode,
    reorderNode,
    setBackground,
    replaceDoc,
    undo,
    redo,
  } = useEditorDoc(initialDoc)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [copying, setCopying] = useState(false)
  const [card, setCard] = useState<RasterizedCard | null>(null)
  const [cardFailed, setCardFailed] = useState(false)
  const stageRef = useRef<Konva.Stage | null>(null)
  // El contenedor va en estado, no en un ref: ver `useStageSize`.
  const [container, setContainer] = useState<HTMLDivElement | null>(null)

  // Cámara del lienzo: independiente del documento (no es contenido, es
  // dónde/cómo se mira, mismo criterio que `selectedId`). 'fit' es el
  // comportamiento de siempre (auto-ajuste, nunca > 1x); 'manual' se activa
  // al usar la rueda, los botones ± /100% o la herramienta "mano".
  const [tool, setTool] = useState<'mover' | 'mano'>('mover')
  // Transitorio: solo mientras se mantiene apretado el espacio. Nunca escribe
  // `tool` — soltar el espacio no puede pisar la herramienta persistente que
  // ya estaba elegida, sea cual sea.
  const [spacePanning, setSpacePanning] = useState(false)
  const isHandActive = tool === 'mano' || spacePanning
  const [viewMode, setViewMode] = useState<'fit' | 'manual'>('fit')
  const [zoom, setZoom] = useState(1)
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 })

  // A partir de `lg` caben los tres paneles a la vez (riel + lienzo +
  // inspector); por debajo, los paneles bajan a una hoja plegable.
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('anadir')
  const [sheetOpen, setSheetOpen] = useState(true)

  // Pestañas del riel de escritorio (Añadir/Plantillas) — en móvil ya viven
  // en `mobilePanel`, que tiene su propia entrada 'plantillas'.
  const [railTab, setRailTab] = useState<'anadir' | 'plantillas'>('anadir')
  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [pendingThumbnail, setPendingThumbnail] = useState<string | null>(null)
  const { confirm, dialog: confirmDialog } = useConfirm()

  const format = formatByKey(doc.format)
  const stage = useStageSize(container, doc.width, doc.height)
  const selectedNode = doc.nodes.find((n) => n.id === selectedId) ?? null

  // El Stage mide siempre el contenedor crudo; el centrado + zoom + pan salen
  // de una sola fórmula válida en los dos modos, así que el zoom por rueda es
  // matemáticamente continuo cruzando fit→manual (la "posición base" en modo
  // fit ya es el centrado de abajo, no {0,0}).
  const effectiveScale = viewMode === 'fit' ? stage.fitScale : zoom
  const pan = viewMode === 'fit' ? { x: 0, y: 0 } : panOffset
  const center = centeredPosition(
    stage.containerWidth,
    stage.containerHeight,
    doc.width,
    doc.height,
    effectiveScale,
  )
  const stageX = center.x + pan.x
  const stageY = center.y + pan.y
  const zoomFromCenter = useCallback(
    (factor: number) => {
      const base = viewMode === 'fit' ? stage.fitScale : zoom
      setViewMode('manual')
      setZoom(clampZoom(base * factor, zoomFloor(stage.fitScale)))
    },
    [viewMode, zoom, stage.fitScale],
  )

  // Mismo orden de preferencia que el ShareModal: la URL real del lote, luego
  // la de referencia de la cotización, y como último recurso una armada del lote.
  const copartUrl =
    shareQuote.vehicle?.source_url ??
    shareQuote.reference_url ??
    (shareQuote.vehicle?.lot
      ? `https://www.copart.com/lot/${shareQuote.vehicle.lot}`
      : null)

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

  // El PNG de la tarjeta pasa por el mismo camino que cualquier imagen del
  // lienzo; `toCanvasSrc` deja pasar las `data:` sin proxear.
  const rasterizedCard = useCanvasImage(card?.dataUrl ?? null)
  const cardImage = {
    image: rasterizedCard.image,
    failed: cardFailed || rasterizedCard.failed,
  }

  const handleStageReady = useCallback((instance: Konva.Stage | null) => {
    stageRef.current = instance
  }, [])

  // Estables: el rasterizador los usa como dependencias del efecto que captura.
  const handleCardReady = useCallback((next: RasterizedCard) => {
    setCard(next)
    setCardFailed(false)
  }, [])
  const handleCardError = useCallback(() => setCardFailed(true), [])

  /** Zoom centrado en el puntero — misma continuidad fit→manual que `stageX`/`stageY`. */
  function handleWheel(e: Konva.KonvaEventObject<WheelEvent>) {
    e.evt.preventDefault()
    const instance = e.target.getStage()
    const pointer = instance?.getPointerPosition()
    if (!pointer) {
      return
    }
    const result = wheelZoom({
      oldScale: effectiveScale,
      stageX,
      stageY,
      pointer,
      deltaY: e.evt.deltaY,
      floor: zoomFloor(stage.fitScale),
    })
    const nextCenter = centeredPosition(
      stage.containerWidth,
      stage.containerHeight,
      doc.width,
      doc.height,
      result.scale,
    )
    setViewMode('manual')
    setZoom(result.scale)
    setPanOffset({ x: result.x - nextCenter.x, y: result.y - nextCenter.y })
  }

  /**
   * Si todavía se estaba en modo "fit", entra a manual desde la escala
   * visible actual — sin salto.
   *
   * Los eventos `dragstart`/`dragend` de Konva burbujean desde el nodo
   * arrastrado hasta el `Stage` (nodo → layer → Stage), y las manijas del
   * `Transformer` (redimensionar) son a su vez nodos `draggable` dentro de
   * ese mismo árbol. El guard corta ahí: solo un arrastre que empieza en el
   * propio `Stage` es un paneo real — si no, `e.target` termina siendo el
   * nodo o la manija, y su posición en px del doc se escribiría como offset
   * de cámara.
   */
  function handlePanDragStart(e: Konva.KonvaEventObject<DragEvent>) {
    if (e.target !== e.target.getStage()) {
      return
    }
    if (viewMode === 'fit') {
      setViewMode('manual')
      setZoom(stage.fitScale)
    }
  }

  function handlePanDragEnd(e: Konva.KonvaEventObject<DragEvent>) {
    if (e.target !== e.target.getStage()) {
      return
    }
    const nextCenter = centeredPosition(
      stage.containerWidth,
      stage.containerHeight,
      doc.width,
      doc.height,
      viewMode === 'fit' ? stage.fitScale : zoom,
    )
    setPanOffset({
      x: e.target.x() - nextCenter.x,
      y: e.target.y() - nextCenter.y,
    })
  }

  const handleFit = useCallback(() => {
    setViewMode('fit')
    setPanOffset({ x: 0, y: 0 })
  }, [])

  function handle100() {
    setViewMode('manual')
    setZoom(1)
  }

  /**
   * Selecciona un elemento y, en móvil, lleva la hoja al inspector: ahí no hay
   * un panel siempre visible que muestre lo que acabas de tocar.
   */
  const handleSelect = useCallback(
    (id: string | null) => {
      setSelectedId(id)
      if (id && !isDesktop) {
        setMobilePanel('editar')
        setSheetOpen(true)
      }
    },
    [isDesktop],
  )

  /** Regenera el texto de un nodo atado a la fecha de subasta. */
  function handleAuctionChange(zone: string, endAtOverride: string | null) {
    if (!selectedId) {
      return
    }
    updateNode(selectedId, {
      text: buildAuctionText(quote, zone as ShareZoneKey, endAtOverride),
      auction: { zone, endAtOverride },
    })
  }

  function handleToggleHidden(id: string) {
    const node = doc.nodes.find((n) => n.id === id)
    if (node) {
      updateNode(id, { hidden: !node.hidden })
    }
  }

  function handleToggleLocked(id: string) {
    const node = doc.nodes.find((n) => n.id === id)
    if (node) {
      updateNode(id, { locked: !node.locked })
    }
  }

  function handleEffect(key: string) {
    const preset = EFFECT_PRESETS.find((p) => p.key === key)
    if (!preset) {
      return
    }
    const node = preset.build(doc)
    addNode(node)
    handleSelect(node.id)
  }

  const handleAdd = useCallback(
    (request: AddRequest) => {
      let node
      switch (request.kind) {
        case 'text':
          node = createTextNode(doc)
          break
        case 'auction':
          node = createAuctionTextNode(
            doc,
            buildAuctionText(quote, 'bolivia', null),
            'bolivia',
          )
          break
        case 'logo':
          node = createLogoNode(doc)
          break
        case 'quote-card':
          node = createQuoteCardNode(doc, card ? card.width / card.height : 1.6)
          break
        case 'shape':
          node = createShapeNode(doc, request.shape)
          break
        case 'photo':
          node = createPhotoNode(doc, request.src)
          break
      }
      addNode(node)
      handleSelect(node.id)
    },
    [doc, quote, card, addNode, handleSelect],
  )

  /** Clona el nodo seleccionado con un offset chico, para que se note al toque. */
  const handleDuplicate = useCallback(() => {
    if (!selectedId || !selectedNode) {
      return
    }
    const clone = {
      ...selectedNode,
      id: nodeId(),
      x: selectedNode.x + 16,
      y: selectedNode.y + 16,
    } as EditorNode
    addNode(clone)
    handleSelect(clone.id)
  }, [selectedId, selectedNode, addNode, handleSelect])

  /**
   * Atajos de teclado tipo Photoshop. Todo lo que significa qué tecla hace
   * qué vive en `resolveKeydownAction` (puro, testeado) — acá solo se
   * ejecutan las acciones y se filtra cuándo NO deben correr: mientras se
   * escribe en un campo (`isEditableTarget`) o con el modal de guardar
   * plantilla abierto, ninguna tecla puede cambiar de herramienta, borrar el
   * nodo seleccionado ni robarle el espacio/flechas/Ctrl+Z a un input nativo.
   */
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (saveModalOpen || isEditableTarget(e.target as HTMLElement | null)) {
        return
      }
      const action = resolveKeydownAction(e)
      if (!action) {
        return
      }
      e.preventDefault()
      switch (action.type) {
        case 'space-down':
          setSpacePanning(true)
          break
        case 'deselect':
          setSelectedId(null)
          break
        case 'delete':
          if (selectedId) {
            removeNode(selectedId)
            setSelectedId(null)
          }
          break
        case 'tool-select':
          setTool('mover')
          break
        case 'tool-hand':
          setTool('mano')
          break
        case 'insert-text':
          handleAdd({ kind: 'text' })
          break
        case 'insert-rect':
          handleAdd({ kind: 'shape', shape: 'rect' })
          break
        case 'insert-ellipse':
          handleAdd({ kind: 'shape', shape: 'ellipse' })
          break
        case 'undo':
          undo()
          break
        case 'redo':
          redo()
          break
        case 'duplicate':
          handleDuplicate()
          break
        case 'nudge':
          if (selectedId && selectedNode && !selectedNode.locked) {
            updateNode(selectedId, {
              x: selectedNode.x + action.dx,
              y: selectedNode.y + action.dy,
            })
          }
          break
        case 'fit':
          handleFit()
          break
        case 'zoom-in':
          zoomFromCenter(ZOOM_STEP_FACTOR)
          break
        case 'zoom-out':
          zoomFromCenter(1 / ZOOM_STEP_FACTOR)
          break
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.code === 'Space') {
        setSpacePanning(false)
      }
    }
    function onBlur() {
      setSpacePanning(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [
    selectedId,
    selectedNode,
    saveModalOpen,
    removeNode,
    updateNode,
    undo,
    redo,
    handleAdd,
    handleDuplicate,
    handleFit,
    zoomFromCenter,
  ])

  /**
   * Alinea la selección contra un borde o el centro del documento.
   *
   * `width` sale siempre de `EditorNode.width` (las 5 variantes lo declaran,
   * incluida la elipse: el documento guarda x/y/width/height en semántica
   * esquina-superior-izquierda para todos los tipos — que
   * `shape-canvas-node.tsx` la traduzca a centro+radios para Konva es un
   * detalle de render, no cambia lo guardado). `height` sale de
   * `EditorNode.height` salvo en texto, que no lo guarda porque Konva lo
   * autocalcula del contenido — ahí se lee una vez, en vivo, del Stage ya
   * montado (mismo `stageRef` que ya usa `renderPng`).
   */
  function handleAlign(edge: AlignEdge) {
    if (!selectedId || !selectedNode) {
      return
    }
    const width = selectedNode.width
    const height =
      selectedNode.type === 'text'
        ? (stageRef.current?.findOne(`#${selectedId}`)?.height() ?? 0)
        : selectedNode.height
    switch (edge) {
      case 'left':
        updateNode(selectedId, { x: 0 })
        break
      case 'center-h':
        updateNode(selectedId, { x: Math.round((doc.width - width) / 2) })
        break
      case 'right':
        updateNode(selectedId, { x: Math.round(doc.width - width) })
        break
      case 'top':
        updateNode(selectedId, { y: 0 })
        break
      case 'center-v':
        updateNode(selectedId, { y: Math.round((doc.height - height) / 2) })
        break
      case 'bottom':
        updateNode(selectedId, { y: Math.round(doc.height - height) })
        break
    }
  }

  /**
   * Rasteriza el lienzo a PNG en la resolución lógica del documento.
   *
   * El `Transformer` vive en su propia capa y se oculta justo antes: si no, las
   * manijas de selección quedarían horneadas en la imagen final.
   *
   * `toDataURL({x,y,width,height,pixelRatio})` recorta en el espacio de
   * pantalla del propio Stage (donde viven `stage.x()`/`stage.y()`), no en px
   * lógicos del doc. Como el Stage mide el contenedor (no el doc) y tiene un
   * offset de centrado+pan, no alcanza con dividir por la escala — hay que
   * resetear el Stage a identidad (posición 0,0, escala 1, tamaño = doc) antes
   * de rasterizar, así el export sale siempre al doc completo sin importar el
   * zoom/pan actual. Se hace de forma síncrona (mutar → exportar → restaurar,
   * sin `await` entre medio) para que el usuario no vea parpadear ni la
   * selección ni el lienzo.
   *
   * `options` es opcional — sin él, exporta PNG a resolución completa
   * (comportamiento de siempre para Descargar/Copiar imagen). Con
   * `pixelRatio`/`mimeType`/`quality` sirve también para la miniatura chica
   * del modal de guardar plantilla, mismo mecanismo, otra resolución.
   */
  function renderPng(
    instance: Konva.Stage,
    options?: { pixelRatio?: number; mimeType?: string; quality?: number },
  ): string {
    const uiLayer = instance.findOne<Konva.Layer>(`.${UI_LAYER_NAME}`)
    uiLayer?.hide()
    const prevPos = instance.position()
    const prevScale = instance.scaleX()
    const prevSize = instance.size()
    try {
      instance.position({ x: 0, y: 0 })
      instance.scale({ x: 1, y: 1 })
      instance.size({ width: doc.width, height: doc.height })
      // Si el canvas estuviera "tainted" por una imagen sin CORS, esta
      // llamada lanzaría y no habría export ninguno.
      return instance.toDataURL({
        ...(options?.pixelRatio != null
          ? { pixelRatio: options.pixelRatio }
          : {}),
        ...(options?.mimeType ? { mimeType: options.mimeType } : {}),
        ...(options?.quality != null ? { quality: options.quality } : {}),
      })
    } finally {
      instance.position(prevPos)
      instance.scale({ x: prevScale, y: prevScale })
      instance.size(prevSize)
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

  /**
   * Copia el PNG al portapapeles, para pegarlo directo en WhatsApp sin pasar
   * por la carpeta de descargas. Mismo patrón que `useCopyVehicle`: el dataURL
   * se relee como blob porque el portapapeles quiere un `Blob`, no una cadena.
   */
  async function handleCopyImage() {
    const instance = stageRef.current
    if (!instance || copying) {
      return
    }
    if (typeof ClipboardItem === 'undefined') {
      toast.error('Tu navegador no soporta copiar imágenes')
      return
    }
    setCopying(true)
    try {
      const dataUrl = renderPng(instance)
      const blob = await (await fetch(dataUrl)).blob()
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ])
      toast.success('Imagen copiada')
    } catch {
      toast.error('No se pudo copiar la imagen')
    } finally {
      setCopying(false)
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

  function handleResetTemplate() {
    replaceDoc(createBaseTemplate(quote, format))
    setSelectedId(null)
  }

  function handleBlankCanvas() {
    replaceDoc(createBlankDoc(quote, format))
    setSelectedId(null)
  }

  const THUMBNAIL_MAX_DIMENSION = 240

  /** Genera la miniatura (mismo mecanismo que `renderPng`, resolución chica) y abre el modal. */
  function handleOpenSaveModal() {
    const instance = stageRef.current
    if (!instance) {
      return
    }
    const pixelRatio = Math.min(
      1,
      THUMBNAIL_MAX_DIMENSION / Math.max(doc.width, doc.height),
    )
    const thumbnail = renderPng(instance, {
      pixelRatio,
      mimeType: 'image/jpeg',
      quality: 0.72,
    })
    setPendingThumbnail(thumbnail)
    setSaveModalOpen(true)
  }

  async function handleSaveTemplate(
    name: string,
    visibility: ShareTemplateVisibility,
  ): Promise<TemplateActionResult> {
    const result = await createTemplate(
      name,
      doc,
      visibility,
      pendingThumbnail ?? undefined,
    )
    if (!result.error) {
      toast.success('Plantilla guardada')
      router.refresh()
    }
    return result
  }

  /**
   * Aplicar una plantilla reformatea al tamaño actual del documento — igual
   * que "Diseño base"/"En blanco" — para que una plantilla guardada en otro
   * formato no aparezca recortada o flotando fuera del lienzo.
   */
  function handleApplyTemplate(templateDoc: EditorDoc) {
    replaceDoc(reformatDoc(templateDoc, format))
    setSelectedId(null)
    toast.success('Plantilla aplicada')
  }

  // Sin toast automático en la rama de error: `TemplateRow` lo muestra
  // inline junto al input para que el usuario corrija el mismo texto que ya
  // escribió, sin perderlo.
  async function handleRenameTemplate(
    id: string,
    name: string,
  ): Promise<TemplateActionResult> {
    const result = await renameTemplate(id, name)
    if (!result.error) {
      toast.success('Plantilla renombrada')
      router.refresh()
    }
    return result
  }

  async function handleDeleteTemplate(
    id: string,
    name: string,
  ): Promise<TemplateActionResult> {
    const ok = await confirm(`¿Eliminar "${name}"? No se puede deshacer.`, {
      title: 'Eliminar plantilla',
      confirmLabel: 'Eliminar',
    })
    if (!ok) {
      return {}
    }
    const result = await deleteTemplate(id)
    if (result.error) {
      toast.error(result.error)
      return result
    }
    toast.success('Plantilla eliminada')
    router.refresh()
    return result
  }

  // No se exporta a medio cargar: el PNG saldría con un placeholder dentro
  // ("Cargando…" o "Generando tarjeta…"), que además se confunde con un fallo.
  const cardPending =
    doc.nodes.some((n) => n.type === 'quote-card') &&
    !cardImage.image &&
    !cardImage.failed
  const canExport =
    stage.fitScale > 0 &&
    doc.nodes.length > 0 &&
    images.allReady &&
    !cardPending

  // Los cuatro paneles se arman una vez y se colocan según el ancho: en
  // escritorio repartidos entre los dos rieles, en móvil de uno en uno dentro de
  // la hoja. Es la razón de elegir el layout en JS y no con clases: pintar los
  // dos árboles y ocultar uno duplicaría inspectores y miniaturas.
  const addPanel = (
    <AddPanel quote={quote} onAdd={handleAdd} onEffect={handleEffect} />
  )

  const inspectorPanel = (
    <InspectorPanel
      node={selectedNode}
      yardTz={quote.yardTz || DEFAULT_YARD_TZ}
      quoteAuctionEndAt={quote.auctionEndAt}
      onChange={(patch) => {
        if (selectedId) {
          updateNode(selectedId, patch)
        }
      }}
      onAuctionChange={handleAuctionChange}
      onRemove={() => {
        if (selectedId) {
          removeNode(selectedId)
          setSelectedId(null)
        }
      }}
    />
  )

  const documentPanel = (
    <DocumentPanel
      doc={doc}
      onFormat={(next) => replaceDoc(reformatDoc(doc, next))}
      onBackground={setBackground}
      onResetTemplate={handleResetTemplate}
      onBlank={handleBlankCanvas}
      onCopyDoc={handleCopyDoc}
      onPasteDoc={handlePasteDoc}
    />
  )

  const layersPanel = (
    <div>
      <p className="label mb-2">Capas</p>
      <LayersPanel
        nodes={doc.nodes}
        selectedId={selectedId}
        onSelect={handleSelect}
        onReorder={reorderNode}
        onToggleHidden={handleToggleHidden}
        onToggleLocked={handleToggleLocked}
      />
    </div>
  )

  const templatesPanel = (
    <TemplatesPanel
      templates={templates}
      currentUserId={currentUserId}
      onSaveClick={handleOpenSaveModal}
      onApply={handleApplyTemplate}
      onRename={handleRenameTemplate}
      onDelete={handleDeleteTemplate}
      onUseBaseTemplate={handleResetTemplate}
      onUseBlankCanvas={handleBlankCanvas}
    />
  )

  // Alto en vivo del nodo de texto seleccionado (Konva lo autocalcula del
  // contenido, no se guarda en el doc). A diferencia de `handleAlign` (que
  // lee el ref dentro de un event handler), esto se pinta en cada render del
  // pill de selección — leer `stageRef.current` ahí violaría las reglas de
  // React, así que se recalcula en un efecto en vez de en el cuerpo del
  // componente.
  const [textSelectionHeight, setTextSelectionHeight] = useState(0)
  useEffect(() => {
    if (selectedNode?.type === 'text') {
      setTextSelectionHeight(
        stageRef.current?.findOne(`#${selectedNode.id}`)?.height() ?? 0,
      )
    }
  }, [selectedNode, doc])
  const selectionHeight =
    selectedNode == null
      ? null
      : selectedNode.type === 'text'
        ? textSelectionHeight
        : selectedNode.height

  const canvas = (
    <div className="flex h-full w-full flex-col">
      <CanvasToolbar
        tool={tool}
        onToolChange={setTool}
        onAdd={handleAdd}
        hasSelection={selectedNode != null}
        onAlign={handleAlign}
      />
      <div
        ref={setContainer}
        className="relative min-h-0 flex-1 overflow-hidden"
        style={{ cursor: isHandActive ? 'grab' : undefined }}
      >
        <EditorCanvas
          doc={doc}
          scale={effectiveScale}
          x={stageX}
          y={stageY}
          width={stage.containerWidth}
          height={stage.containerHeight}
          selectedId={selectedId}
          card={cardImage}
          panMode={isHandActive}
          onSelect={isHandActive ? () => {} : handleSelect}
          onChangeNode={updateNode}
          onStageReady={handleStageReady}
          onWheel={handleWheel}
          onDragStart={handlePanDragStart}
          onDragEnd={handlePanDragEnd}
        />
        <KeyboardHintBanner />
        {selectedNode ? (
          <SelectionInfoPill
            width={selectedNode.width}
            height={selectionHeight ?? 0}
            x={selectedNode.x}
            y={selectedNode.y}
          />
        ) : (
          <SelectionInfoPill width={doc.width} height={doc.height} />
        )}
        <ZoomControls
          zoomPercent={Math.round(effectiveScale * 100)}
          onZoomIn={() => zoomFromCenter(ZOOM_STEP_FACTOR)}
          onZoomOut={() => zoomFromCenter(1 / ZOOM_STEP_FACTOR)}
          onFit={handleFit}
          on100={handle100}
        />
      </div>
    </div>
  )

  return (
    <div className="flex h-dvh flex-col bg-(--color-paper)">
      {/*
        Rasteriza la tarjeta una sola vez al abrir, esté o no en el lienzo: así
        añadirla es instantáneo y ya se conoce su proporción real.
      */}
      <QuoteCardRasterizer
        data={exportData}
        template={exportTemplate}
        onReady={handleCardReady}
        onError={handleCardError}
      />

      <header className="flex shrink-0 items-center gap-1.5 border-b border-(--color-line) bg-(--color-surface) px-3 py-2 sm:gap-2 sm:px-4 sm:py-2.5">
        <div className="flex gap-1.5">
          <Link
            href="/cotizaciones"
            className="btn btn-link shrink-0 gap-1.5"
            title="Volver a cotizaciones"
          >
            <ArrowLeft size={15} />
            <span className="hidden sm:inline">Volver</span>
          </Link>

          <div className="hidden h-5 w-px shrink-0 bg-(--color-line) sm:block" />

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-(--color-ink)">
              {quote.title}
            </p>
            {/* La segunda línea es contexto, no acción: en móvil cede el sitio. */}
            <p
              className={`hidden text-xs text-(--color-ink-faint) sm:block ${tab === 'lienzo' ? 'font-mono' : ''}`}
            >
              {tab === 'lienzo'
                ? `${format.label} · ${doc.width}×${doc.height} px`
                : 'Texto para compartir'}
            </p>
          </div>
        </div>

        {/*
          Los avisos de fallos sí sobreviven en móvil, y como pastillas
          aparte: son lo único del encabezado que puede explicar un PNG con un
          hueco dentro (fotos que no cargaron) o sin la tarjeta de precio
          (falló al generarse).
        */}
        <div className="mx-auto flex items-center gap-2">
          {tab === 'lienzo' && images.failed.length > 0 && (
            <span
              title={
                images.failed.length === 1
                  ? 'No se pudo cargar una imagen'
                  : `No se pudieron cargar ${images.failed.length} imágenes`
              }
              className="badge badge-rust shrink-0"
            >
              <AlertTriangle size={12} />
              {images.failed.length}
            </span>
          )}

          {tab === 'lienzo' && cardFailed && (
            <span
              title="No se pudo generar la tarjeta de cotización"
              className="badge badge-rust shrink-0"
            >
              <AlertTriangle size={12} />
              Tarjeta
            </span>
          )}

          <div className="flex shrink-0 gap-1 rounded-lg bg-(--color-surface-2) p-1">
            {(['lienzo', 'texto'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-md px-2.5 py-1 text-sm font-medium capitalize transition-colors sm:px-3 ${
                  tab === key
                    ? 'bg-(--color-surface) text-(--color-ink) shadow-sm'
                    : 'text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        {tab === 'lienzo' && (
          <>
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
              onClick={handleCopyImage}
              disabled={copying || !canExport}
              className="btn btn-icon"
              title="Copiar la imagen al portapapeles"
            >
              {copying ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Copy size={15} />
              )}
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
              <span className="hidden sm:inline">Descargar</span>
            </button>
          </>
        )}

        <ThemeToggle />
      </header>

      {tab === 'texto' ? (
        <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <TextComposer
            quote={shareQuote}
            advisorName={advisorName}
            copartUrl={copartUrl}
          />
        </main>
      ) : isDesktop ? (
        <div className="flex min-h-0 flex-1 flex-row">
          <aside className="flex w-64 shrink-0 flex-col overflow-y-auto border-r border-(--color-line) bg-(--color-surface)">
            <div className="flex shrink-0 gap-1 rounded-lg bg-(--color-surface-2) p-1 m-3 mb-0">
              {(
                [
                  { key: 'anadir', label: 'Añadir' },
                  { key: 'plantillas', label: 'Plantillas' },
                ] as const
              ).map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRailTab(key)}
                  className={`flex-1 rounded-md px-2.5 py-1 text-sm font-medium transition-colors ${
                    railTab === key
                      ? 'bg-(--color-surface) text-(--color-ink) shadow-sm'
                      : 'text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {railTab === 'anadir' ? addPanel : templatesPanel}
            </div>
          </aside>

          <main className="min-h-0 flex-1 p-4">{canvas}</main>

          <aside className="flex min-h-0 w-72 shrink-0 flex-col border-l border-(--color-line) bg-(--color-surface)">
            <div className="shrink-0 space-y-5 overflow-y-auto p-4">
              {inspectorPanel}
              {selectedNode == null && documentPanel}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto border-t border-(--color-line) p-4">
              {layersPanel}
            </div>
          </aside>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <main className="min-h-0 flex-1 p-2">{canvas}</main>

          <EditorMobileSheet
            panel={mobilePanel}
            onPanel={setMobilePanel}
            open={sheetOpen}
            onToggle={() => setSheetOpen((v) => !v)}
          >
            {mobilePanel === 'anadir' && addPanel}
            {mobilePanel === 'plantillas' && templatesPanel}
            {mobilePanel === 'editar' && inspectorPanel}
            {mobilePanel === 'diseno' && documentPanel}
            {mobilePanel === 'capas' && layersPanel}
          </EditorMobileSheet>
        </div>
      )}

      {pendingThumbnail && (
        <SaveTemplateModal
          open={saveModalOpen}
          onClose={() => setSaveModalOpen(false)}
          doc={doc}
          thumbnail={pendingThumbnail}
          onSave={handleSaveTemplate}
        />
      )}
      {confirmDialog}
    </div>
  )
}
