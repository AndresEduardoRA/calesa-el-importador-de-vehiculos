'use client'

import { useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import {
  SocialArtCard,
  type SocialArtCardProps,
} from '@/features/share/components/social-art-card'

const MIN_ZOOM = 1
const MAX_ZOOM = 4
const ZOOM_STEP = 0.4

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}

// Lightbox del preview de SocialArtCard: mismo componente Modal que usa el
// resto del proyecto (con z-index elevado para apilarse sobre ShareModal),
// zoom por rueda/botones + pan por arrastre, y expandir a pantalla completa
// (el tamaño "full" que ya define Modal).
//
// El caller sólo lo monta mientras debe estar visible (ver ShareModal), así
// que el estado de zoom/pan nace limpio en cada apertura sin necesitar un
// efecto de reset.
export function SocialArtLightbox({
  onClose,
  cardProps,
}: {
  onClose: () => void
  cardProps: SocialArtCardProps
}) {
  const [expanded, setExpanded] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [viewer, setViewer] = useState({ w: 0, h: 0 })
  const viewerRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    x: number
    y: number
    panX: number
    panY: number
  } | null>(null)

  const cardW = cardProps.width ?? 1080
  const cardH = cardProps.height ?? 1920

  useEffect(() => {
    const el = viewerRef.current
    if (!el) {
      return
    }
    const obs = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) {
        return
      }
      setViewer({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  // Listener nativo: el onWheel sintético de React es pasivo y no permite
  // preventDefault (necesario para que la rueda no scrollee la página).
  useEffect(() => {
    const el = viewerRef.current
    if (!el) {
      return
    }
    function onWheel(e: WheelEvent) {
      e.preventDefault()
      setZoom((z) =>
        clamp(z + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP), MIN_ZOOM, MAX_ZOOM),
      )
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const fitScale =
    viewer.w > 0 && viewer.h > 0
      ? Math.min(viewer.w / cardW, viewer.h / cardH)
      : 0
  const displayScale = fitScale * zoom

  function clampPan(next: { x: number; y: number }, scale: number) {
    const renderedW = cardW * scale
    const renderedH = cardH * scale
    const maxX = Math.max(0, (renderedW - viewer.w) / 2)
    const maxY = Math.max(0, (renderedH - viewer.h) / 2)
    return { x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) }
  }

  function zoomBy(delta: number) {
    setZoom((z) => {
      const next = clamp(z + delta, MIN_ZOOM, MAX_ZOOM)
      setPan((p) =>
        next === 1 ? { x: 0, y: 0 } : clampPan(p, fitScale * next),
      )
      return next
    })
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (zoom <= 1) {
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }
  }
  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) {
      return
    }
    const dx = e.clientX - dragRef.current.x
    const dy = e.clientY - dragRef.current.y
    setPan(
      clampPan(
        { x: dragRef.current.panX + dx, y: dragRef.current.panY + dy },
        displayScale,
      ),
    )
  }
  function handlePointerUp() {
    dragRef.current = null
  }
  function handleDoubleClick() {
    setZoom((z) => (z > 1.01 ? 1 : 2.5))
    setPan({ x: 0, y: 0 })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Vista previa"
      size={expanded ? 'full' : 'lg'}
      noPadding
      zIndex={10000}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-(--color-line) px-3 py-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => zoomBy(-ZOOM_STEP)}
            disabled={zoom <= MIN_ZOOM}
            className="btn btn-ghost btn-sm disabled:opacity-40"
            aria-label="Alejar"
            title="Alejar"
          >
            <ZoomOut size={15} />
          </button>
          <span className="w-11 text-center text-xs tabular-nums text-(--color-ink-faint)">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => zoomBy(ZOOM_STEP)}
            disabled={zoom >= MAX_ZOOM}
            className="btn btn-ghost btn-sm disabled:opacity-40"
            aria-label="Acercar"
            title="Acercar"
          >
            <ZoomIn size={15} />
          </button>
          {zoom > 1 && (
            <button
              type="button"
              onClick={() => {
                setZoom(1)
                setPan({ x: 0, y: 0 })
              }}
              className="btn btn-ghost btn-sm"
              aria-label="Restablecer zoom"
              title="Restablecer zoom"
            >
              <RotateCcw size={14} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="btn btn-ghost btn-sm"
          aria-label={
            expanded ? 'Salir de pantalla completa' : 'Pantalla completa'
          }
          title={expanded ? 'Salir de pantalla completa' : 'Pantalla completa'}
        >
          {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
      </div>

      <div
        ref={viewerRef}
        className={`relative min-h-0 flex-1 overflow-hidden bg-(--color-surface-2) ${
          zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        {displayScale > 0 && (
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              width: cardW,
              height: cardH,
              transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${displayScale})`,
              transformOrigin: 'center center',
              boxShadow: '0 8px 40px rgba(0,0,0,0.25)',
            }}
          >
            <SocialArtCard {...cardProps} />
          </div>
        )}
      </div>
    </Modal>
  )
}
