'use client'

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { toPng } from 'html-to-image'
import {
  Image as ImageIcon,
  Loader2,
  Share2,
  Sparkles,
  Send,
  Download,
  RefreshCw,
  Copy,
  ExternalLink,
  AlignLeft,
  Plus,
  Maximize2,
} from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import {
  QuoteExportCard,
  type QuoteExportData,
} from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import type { QuoteWithLinks } from '@/features/cotizaciones/list/components/quote-list-item'
import { BRAND, NETWORK_ORDER, AI_CHIPS } from '../../cotizaciones/constants'
import { BrandGlyph } from '../../cotizaciones/list/components/quote-accordion/parts'
import {
  buildVehicleText,
  formatForNetwork,
  buildShareUrl,
  parseWallClock,
  SHARE_ZONES,
  type ShareZoneKey,
} from '../share'
import { useCopyVehicle } from '../hooks/useCopyVehicle'
import type { Network } from '../../cotizaciones/list/components/quote-accordion/types'
import {
  SocialArtCard,
  ART_FORMATS,
  type ArtType,
  type ArtFormat,
  type SocialArtCardProps,
} from '@/features/share/components/social-art-card'
import { SocialArtLightbox } from '../../cotizaciones/list/components/quote-accordion/SocialArtLightbox'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'

type ActiveSelection = Network | 'raw'

export function ShareModal({
  open,
  onClose,
  quote,
  exportData,
  titleText,
  defaultMode = 'cotizacion',
  advisor,
}: {
  open: boolean
  onClose: () => void
  quote: QuoteWithLinks
  exportData: QuoteExportData
  shareTitle: string
  titleText?: string | undefined
  defaultMode?: 'cotizacion' | 'fotos' | 'social' | undefined
  advisor?: { name: string | null; phone: string | null } | null | undefined
}) {
  const [shareTab, setShareTab] = useState<'texto' | 'imagen'>('imagen')
  const [imageMode, setImageMode] = useState<'cotizacion' | 'fotos' | 'social'>(
    defaultMode,
  )
  const [artType, setArtType] = useState<ArtType>('collage-light')
  const [artFormat, setArtFormat] = useState<ArtFormat>(ART_FORMATS[0]!)
  const [imageFit, setImageFit] = useState<'cover' | 'contain'>('cover')
  const [socialMainIdx, setSocialMainIdx] = useState(0)
  const [copyingSocial, setCopyingSocial] = useState(false)
  const [downloadingSocial, setDownloadingSocial] = useState(false)
  const [socialLightboxOpen, setSocialLightboxOpen] = useState(false)
  const socialExportRef = useRef<HTMLDivElement>(null)

  // Timezone zone — applies to raw text and social art
  const [zone, setZone] = useState<ShareZoneKey>('bolivia')
  const [overrideEndAt, setOverrideEndAt] = useState<Date | null>(null)

  // Active selection: "raw" = no AI, Network = AI-generated for that network
  const [activeSelection, setActiveSelection] = useState<ActiveSelection>('raw')
  const [text, setText] = useState('')
  const [aiInstruction, setAiInstruction] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const imageRef = useRef<HTMLDivElement>(null)
  const cacheRef = useRef<Partial<Record<ActiveSelection, string>>>({})

  const {
    exportRef,
    logoBase64,
    copying,
    renderForCopy,
    copyImg,
    copyingImages,
    copyImageUrl,
    copyAllImages,
  } = useCopyVehicle(quote)

  const vehicleText = useMemo(
    () => buildVehicleText(quote, zone, advisor?.name ?? null),
    [quote, zone, advisor?.name],
  )

  // Total a mostrar en el arte social: oficial usa el tipo de cambio oficial,
  // "blue" y "both" usan el paralelo (mismo criterio que QuoteListItem/VehiclesList).
  const socialTotalUsd =
    (quote.exchange_mode ?? 'both') === 'official'
      ? quote.computed_total_usd
      : quote.computed_total_usd_blue

  // Ref so effects always read the latest vehicleText without stale closures
  const vehicleTextRef = useRef(vehicleText)
  useEffect(() => {
    vehicleTextRef.current = vehicleText
  })

  // Reset state on (re)open, ajustado durante el render en vez de en un
  // efecto (evita el set-state sync; también evita depender de un ref).
  const [prevResetKey, setPrevResetKey] = useState({ open, defaultMode })
  if (open !== prevResetKey.open || defaultMode !== prevResetKey.defaultMode) {
    setPrevResetKey({ open, defaultMode })
    if (open) {
      const rawText = vehicleText
      setActiveSelection('raw')
      setText(rawText)
      setImageMode(defaultMode as 'cotizacion' | 'fotos' | 'social')
      setSocialMainIdx(0)
      setArtType('collage-light')
      setArtFormat(ART_FORMATS[0]!)
      setImageFit('cover')
      setSocialLightboxOpen(false)

      // Presetear fecha de subasta desde DB: vehículo vinculado (hora del yard),
      // o la fecha de creación de la cotización si no hay vehículo.
      const v = quote.vehicle
      if (v?.auction_end_at) {
        const yardTz = v.yard_time_zone || 'America/Los_Angeles'
        const wc = parseWallClock(v.auction_end_at)
        setOverrideEndAt(wc ? fromZonedTime(wc, yardTz) : null)
      } else {
        setOverrideEndAt(new Date(quote.created_at))
      }
    }
  }
  // Mutación del cache (no participa en el render) en un efecto aparte.
  useEffect(() => {
    if (open) {
      cacheRef.current = { raw: vehicleTextRef.current }
    }
  }, [open, defaultMode])

  // In raw mode: keep text in sync when zone changes (updates vehicleText)
  const [prevSyncKey, setPrevSyncKey] = useState({
    vehicleText,
    activeSelection,
  })
  if (
    vehicleText !== prevSyncKey.vehicleText ||
    activeSelection !== prevSyncKey.activeSelection
  ) {
    setPrevSyncKey({ vehicleText, activeSelection })
    if (activeSelection === 'raw') {
      setText(vehicleText)
    }
  }
  useEffect(() => {
    if (activeSelection === 'raw') {
      cacheRef.current['raw'] = vehicleText
    }
  }, [vehicleText, activeSelection])

  const vehicleImages = useMemo(() => {
    const v = quote.vehicle
    if (!v) {
      return []
    }
    return [
      v.image_url,
      v.image_url_2,
      v.image_url_3,
      v.image_url_4,
      v.image_url_5,
    ].filter((u): u is string => typeof u === 'string' && u.trim() !== '')
  }, [quote.vehicle])

  const copartUrl = useMemo(() => {
    if (quote.vehicle?.source_url) {
      return quote.vehicle.source_url
    }
    if (quote.reference_url) {
      return quote.reference_url
    }
    if (quote.vehicle?.lot) {
      return `https://www.copart.com/lot/${quote.vehicle.lot}`
    }
    return null
  }, [quote.vehicle, quote.reference_url])

  async function copyCurrentText() {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Texto copiado')
    } catch {
      toast.error('No se pudo copiar el texto')
    }
  }

  const generateFor = useCallback(
    async (net: Network) => {
      setGenerating(true)
      try {
        const resp = await fetch('/api/share/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            network: net,
            vehicle: vehicleTextRef.current,
            referenceUrl: quote.reference_url ?? '',
          }),
        })
        const data = (await resp.json()) as { text?: string; error?: string }
        if (!resp.ok || !data.text) {
          const fb = formatForNetwork(vehicleTextRef.current).text
          cacheRef.current[net] = fb
          setText(fb)
          toast.error(data.error ?? 'No se pudo generar el texto')
          return
        }
        cacheRef.current[net] = data.text
        setText(data.text)
      } catch {
        const fb = formatForNetwork(vehicleTextRef.current).text
        cacheRef.current[net] = fb
        setText(fb)
        toast.error('Error al conectar con el asistente')
      } finally {
        setGenerating(false)
      }
    },
    [quote.reference_url],
  )

  function select(sel: ActiveSelection) {
    if (generating) {
      return
    }
    setActiveSelection(sel)
    if (sel === 'raw') {
      const cached = cacheRef.current['raw']
      setText(cached ?? vehicleTextRef.current)
      if (cached === undefined) {
        cacheRef.current['raw'] = vehicleTextRef.current
      }
    } else {
      const cached = cacheRef.current[sel]
      if (cached !== undefined) {
        setText(cached)
      } else {
        void generateFor(sel)
      }
    }
  }

  function handleTextChange(value: string) {
    setText(value)
    cacheRef.current[activeSelection] = value
  }

  async function runAi(instruction: string) {
    const ins = instruction.trim()
    if (!ins || aiLoading || !text.trim()) {
      return
    }
    setAiLoading(true)
    try {
      const resp = await fetch('/api/share/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, instruction: ins }),
      })
      const data = (await resp.json()) as { text?: string; error?: string }
      if (!resp.ok || !data.text) {
        toast.error(data.error ?? 'No se pudo reescribir el texto')
        return
      }
      setText(data.text)
      cacheRef.current[activeSelection] = data.text
      setAiInstruction('')
      toast.success('Texto actualizado')
    } catch {
      toast.error('Error al conectar con el asistente')
    } finally {
      setAiLoading(false)
    }
  }

  async function handleShareTo() {
    if (activeSelection === 'raw') {
      return
    }
    const url = buildShareUrl(activeSelection, text, quote.reference_url ?? '')
    if (!url) {
      try {
        await navigator.clipboard.writeText(text)
        toast.success('Texto copiado. Pégalo en tu estado de WhatsApp.')
      } catch {
        toast.error('No se pudo copiar el texto')
      }
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  async function handleDownloadImage() {
    const node = imageRef.current
    if (!node || downloading) {
      return
    }
    setDownloading(true)
    try {
      const dataUrl = await toPng(node, {
        cacheBust: true,
        pixelRatio: 2,
        width: node.scrollWidth,
        height: node.scrollHeight,
      })
      const link = document.createElement('a')
      link.download = `${titleText ?? 'cotizacion'}.png`
      link.href = dataUrl
      link.click()
    } catch {
      toast.error('No se pudo descargar la imagen')
    } finally {
      setDownloading(false)
    }
  }

  async function handleCopySocial() {
    const node = socialExportRef.current
    if (!node || copyingSocial) {
      return
    }
    setCopyingSocial(true)
    try {
      const dataUrl = await toPng(node, {
        width: artFormat.width,
        height: artFormat.height,
        pixelRatio: 1,
        cacheBust: true,
      })
      const blob = await fetch(dataUrl).then((r) => r.blob())
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type]: blob }),
      ])
      toast.success('Arte copiado al portapapeles')
    } catch {
      toast.error('No se pudo copiar el arte')
    } finally {
      setCopyingSocial(false)
    }
  }

  async function handleDownloadSocial() {
    const node = socialExportRef.current
    if (!node || downloadingSocial) {
      return
    }
    setDownloadingSocial(true)
    try {
      const dataUrl = await toPng(node, {
        width: artFormat.width,
        height: artFormat.height,
        pixelRatio: 1,
        cacheBust: true,
      })
      const link = document.createElement('a')
      link.download = `${titleText ?? 'arte'}-social-${artType}.png`
      link.href = dataUrl
      link.click()
    } catch {
      toast.error('No se pudo descargar el arte')
    } finally {
      setDownloadingSocial(false)
    }
  }

  const isRaw = activeSelection === 'raw'
  const isAiNetwork = !isRaw

  // Social art preview dimensions (formato seleccionado, escalado a un preview de hasta 480px)
  const SOCIAL_W = artFormat.width
  const SOCIAL_H = artFormat.height
  const PREVIEW_MAX = 480
  const socialScale = Math.min(PREVIEW_MAX / SOCIAL_W, PREVIEW_MAX / SOCIAL_H)
  const socialPreviewW = Math.round(SOCIAL_W * socialScale)
  const socialPreviewH = Math.round(SOCIAL_H * socialScale)
  const yardTz = quote.vehicle?.yard_time_zone ?? 'America/Los_Angeles'
  const displayTz = SHARE_ZONES.find((z) => z.key === zone)?.tz ?? yardTz

  // Props de SocialArtCard — una sola fuente de verdad para el preview chico,
  // el lightbox y el nodo off-screen usado para copiar/descargar en full-res.
  const socialCardProps: SocialArtCardProps = useMemo(
    () => ({
      artType,
      width: artFormat.width,
      height: artFormat.height,
      vehicleName: quote.vehicle?.name ?? quote.title ?? '',
      year: quote.vehicle?.year ?? null,
      price: socialTotalUsd,
      auctionDate: quote.vehicle?.auction_date ?? null,
      auctionEndAt: overrideEndAt
        ? overrideEndAt.toISOString()
        : (quote.vehicle?.auction_end_at ?? null),
      images: vehicleImages,
      mainImageIndex: socialMainIdx,
      logoUrl: logoBase64 ?? null,
      advisorName: advisor?.name ?? null,
      advisorPhone: advisor?.phone ?? null,
      imageFit,
      displayTz,
      yardTz,
    }),
    [
      artType,
      artFormat.width,
      artFormat.height,
      quote.vehicle?.name,
      quote.title,
      quote.vehicle?.year,
      socialTotalUsd,
      quote.vehicle?.auction_date,
      overrideEndAt,
      quote.vehicle?.auction_end_at,
      vehicleImages,
      socialMainIdx,
      logoBase64,
      advisor?.name,
      advisor?.phone,
      imageFit,
      displayTz,
      yardTz,
    ],
  )

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Compartir"
        size="lg"
        noPadding
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Tabs */}
          <div className="flex shrink-0 border-b border-(--color-line)">
            {(['imagen', 'texto'] as const).map((tk) => (
              <button
                key={tk}
                type="button"
                onClick={() => setShareTab(tk)}
                className={`flex-1 px-4 py-2.5 text-sm font-medium capitalize transition-colors ${
                  shareTab === tk
                    ? 'border-b-2 border-(--color-copper) text-(--color-ink)'
                    : 'text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                }`}
              >
                {tk}
              </button>
            ))}
          </div>

          {/* Body */}
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <p className="mb-3 text-xs text-(--color-ink-faint)">
              Creado por{' '}
              {quote.creator?.full_name ?? quote.creator?.handle ?? '—'}
            </p>
            {shareTab === 'texto' ? (
              <div className="space-y-4">
                {/* Copart verification link */}
                {copartUrl && (
                  <div className="flex items-center gap-1.5 text-sm">
                    <span className="text-(--color-ink-faint)">
                      Verificar fecha en Copart:
                    </span>
                    <a
                      href={copartUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 font-medium text-(--color-copper) hover:underline"
                    >
                      {quote.vehicle?.lot
                        ? `Lote ${quote.vehicle.lot}`
                        : 'Abrir lote'}
                      <ExternalLink size={12} />
                    </a>
                  </div>
                )}

                {/* Selector row: raw + network options */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Raw text option */}
                  <button
                    type="button"
                    onClick={() => select('raw')}
                    title="Texto base (sin IA)"
                    aria-label="Texto base (sin IA)"
                    className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                      isRaw
                        ? 'border-(--color-copper) bg-(--color-copper)/10'
                        : 'border-(--color-line) hover:bg-(--color-surface-2)'
                    }`}
                  >
                    <AlignLeft
                      size={16}
                      className={
                        isRaw
                          ? 'text-(--color-copper)'
                          : 'text-(--color-ink-soft)'
                      }
                    />
                  </button>

                  {/* Vertical divider */}
                  <span className="h-6 w-px bg-(--color-line)" />

                  {/* Network buttons (AI) */}
                  {NETWORK_ORDER.map((net) => (
                    <button
                      key={net}
                      type="button"
                      onClick={() => select(net)}
                      disabled={generating}
                      title={BRAND[net].label}
                      aria-label={BRAND[net].label}
                      className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors disabled:opacity-50 ${
                        activeSelection === net
                          ? 'border-(--color-copper) bg-(--color-copper)/10'
                          : 'border-(--color-line) hover:bg-(--color-surface-2)'
                      }`}
                    >
                      {generating && activeSelection === net ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <BrandGlyph
                          path={BRAND[net].path}
                          color={BRAND[net].color}
                        />
                      )}
                    </button>
                  ))}

                  {/* Regenerate — only for AI networks */}
                  {isAiNetwork && (
                    <button
                      type="button"
                      onClick={() =>
                        void generateFor(activeSelection as Network)
                      }
                      disabled={generating}
                      title="Regenerar con IA"
                      aria-label="Regenerar con IA"
                      className="ml-auto flex h-10 w-10 items-center justify-center rounded-full border border-(--color-line) transition-colors hover:bg-(--color-surface-2) disabled:opacity-50"
                    >
                      <RefreshCw
                        size={16}
                        className={generating ? 'animate-spin' : ''}
                      />
                    </button>
                  )}
                </div>

                {/* Zone selector — only in raw mode */}
                {isRaw && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-(--color-ink-faint)">
                      Zona horaria:
                    </span>
                    <div className="flex gap-1">
                      {SHARE_ZONES.map((z) => (
                        <button
                          key={z.key}
                          type="button"
                          onClick={() => setZone(z.key)}
                          className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                            zone === z.key
                              ? 'border-(--color-copper) bg-(--color-copper)/10 text-(--color-ink)'
                              : 'border-(--color-line) text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                          }`}
                        >
                          {z.short}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Live editable text */}
                <textarea
                  className="input min-h-45 w-full resize-y font-sans text-sm leading-relaxed"
                  value={text}
                  onChange={(e) => handleTextChange(e.target.value)}
                  placeholder={
                    generating
                      ? 'Generando con IA…'
                      : 'Tu mensaje aparecerá aquí…'
                  }
                  disabled={generating}
                />

                {/* AI assistant */}
                <div className="space-y-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-(--color-ink-soft)">
                    <Sparkles size={13} /> Asistente IA
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      className="input flex-1 text-sm"
                      placeholder="Pídele un cambio…"
                      value={aiInstruction}
                      onChange={(e) => setAiInstruction(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          runAi(aiInstruction)
                        }
                      }}
                      disabled={aiLoading}
                    />
                    <button
                      type="button"
                      onClick={() => runAi(aiInstruction)}
                      disabled={aiLoading || !aiInstruction.trim()}
                      className="btn btn-primary btn-sm"
                    >
                      {aiLoading ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Send size={13} />
                      )}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {AI_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => runAi(chip)}
                        disabled={aiLoading}
                        className="rounded-full border border-(--color-line) px-2.5 py-1 text-xs transition-colors hover:bg-(--color-surface) disabled:opacity-50"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={copyCurrentText}
                    disabled={generating || !text.trim()}
                    title="Copiar texto"
                    className="btn btn-primary btn-sm flex-1"
                  >
                    <Copy size={14} /> Copiar
                  </button>
                  {isAiNetwork && (
                    <button
                      type="button"
                      onClick={handleShareTo}
                      disabled={generating || !text.trim()}
                      className="btn btn-ghost btn-sm"
                    >
                      {activeSelection === 'wa_status' ? (
                        <>
                          <Copy size={14} /> Copiar para Estado
                        </>
                      ) : (
                        <>
                          <Share2 size={14} /> Compartir en{' '}
                          {BRAND[activeSelection as Network].label}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Modo: cotización / fotos / social */}
                <div className="flex gap-1 rounded-lg bg-(--color-surface-2) p-1">
                  {(
                    [
                      ['cotizacion', 'Cotización'],
                      ['social', 'Social'],
                      ['fotos', 'Fotos'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setImageMode(mode)}
                      className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                        imageMode === mode
                          ? 'bg-(--color-surface) text-(--color-ink) shadow-sm'
                          : 'text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {imageMode === 'cotizacion' ? (
                  <>
                    <div className="overflow-x-auto rounded-lg border border-(--color-line)">
                      <div ref={imageRef} className="inline-block">
                        <QuoteExportCard
                          data={{ ...exportData, logoUrl: logoBase64 }}
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={copyImg}
                        disabled={copying}
                        className="btn btn-primary btn-sm flex-1"
                      >
                        {copying ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <ImageIcon size={13} />
                        )}
                        Copiar al portapapeles
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadImage}
                        disabled={downloading}
                        className="btn btn-ghost btn-sm flex-1"
                      >
                        {downloading ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Download size={13} />
                        )}
                        Descargar imagen
                      </button>
                    </div>
                    {quote.vehicle?.id && (
                      <a
                        href={`/cotizaciones/nuevo?vehicle_id=${quote.vehicle.id}`}
                        className="btn btn-ghost btn-sm w-full justify-center gap-1"
                        onClick={onClose}
                      >
                        <Plus size={13} /> Nueva cotización
                      </a>
                    )}
                  </>
                ) : imageMode === 'social' ? (
                  <div className="space-y-3">
                    {copartUrl && (
                      <div className="flex items-center gap-1.5 text-sm">
                        <span className="text-(--color-ink-faint)">
                          Verificar fecha en Copart:
                        </span>
                        <a
                          href={copartUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 font-medium text-(--color-copper) hover:underline"
                        >
                          {quote.vehicle?.lot
                            ? `Lote ${quote.vehicle.lot}`
                            : 'Abrir lote'}
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    )}
                    {/* ── Compact controls ── */}
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Layout: Collage / Simple */}
                      <div className="flex overflow-hidden rounded-md border border-(--color-line)">
                        {(['collage', 'simple'] as const).map((layout) => {
                          const isActive = artType.startsWith(layout)
                          const theme = artType.endsWith('-light')
                            ? 'light'
                            : 'bg'
                          return (
                            <button
                              key={layout}
                              type="button"
                              onClick={() =>
                                setArtType(`${layout}-${theme}` as ArtType)
                              }
                              className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                isActive
                                  ? 'bg-(--color-copper)/12 text-(--color-ink)'
                                  : 'text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                              }`}
                            >
                              {layout === 'collage' ? 'Collage' : 'Simple'}
                            </button>
                          )
                        })}
                      </div>

                      {/* Theme: Claro / Foto */}
                      {/* <div className="flex overflow-hidden rounded-md border border-(--color-line)">
                        {(["light", "bg"] as const).map((theme) => {
                          const isActive = artType.endsWith(`-${theme}`);
                          const layout = artType.startsWith("collage")
                            ? "collage"
                            : "simple";
                          return (
                            <button
                              key={theme}
                              type="button"
                              onClick={() =>
                                setArtType(`${layout}-${theme}` as ArtType)
                              }
                              className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                isActive
                                  ? "bg-(--color-copper)/12 text-(--color-ink)"
                                  : "text-(--color-ink-faint) hover:text-(--color-ink-soft)"
                              }`}
                            >
                              {theme === "light" ? "Claro" : "Foto"}
                            </button>
                          );
                        })}
                      </div> */}

                      {/* Image fit: Recortar / Completa */}
                      <div className="flex overflow-hidden rounded-md border border-(--color-line)">
                        {(['cover', 'contain'] as const).map((fit) => (
                          <button
                            key={fit}
                            type="button"
                            onClick={() => setImageFit(fit)}
                            className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              imageFit === fit
                                ? 'bg-(--color-copper)/12 text-(--color-ink)'
                                : 'text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                            }`}
                          >
                            {fit === 'cover' ? 'Recortar' : 'Completa'}
                          </button>
                        ))}
                      </div>

                      {/* Zone */}
                      <div className="ml-auto flex gap-1">
                        {SHARE_ZONES.map((z) => (
                          <button
                            key={z.key}
                            type="button"
                            onClick={() => setZone(z.key)}
                            className={`rounded-full border px-2 py-0.5 text-xs transition-colors ${
                              zone === z.key
                                ? 'border-(--color-copper) bg-(--color-copper)/10 text-(--color-ink)'
                                : 'border-(--color-line) text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                            }`}
                          >
                            {z.short}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* ── Formato de imagen ── */}
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 text-[0.65rem] font-medium uppercase tracking-[0.1em] text-(--color-ink-faint)">
                        Formato:
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {ART_FORMATS.map((f) => (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() => setArtFormat(f)}
                            className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                              artFormat.key === f.key
                                ? 'border-(--color-copper) bg-(--color-copper)/10 text-(--color-ink)'
                                : 'border-(--color-line) text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* ── Date/time override ── */}
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 text-[0.65rem] font-medium uppercase tracking-[0.1em] text-(--color-ink-faint)">
                        Subasta:
                      </span>
                      <div className="flex-1">
                        <DateTimePicker
                          mode="datetime"
                          value={
                            overrideEndAt
                              ? toZonedTime(overrideEndAt, displayTz)
                              : null
                          }
                          onChange={(d) =>
                            setOverrideEndAt(
                              d ? fromZonedTime(d, displayTz) : null,
                            )
                          }
                          placeholder="— del vehículo"
                        />
                      </div>

                      {overrideEndAt && (
                        <span className="shrink-0 text-[0.65rem] text-(--color-ink-faint)">
                          override
                        </span>
                      )}
                    </div>

                    {/* ── Compact photo strip ── */}
                    {vehicleImages.length > 1 && (
                      <div className="flex items-center gap-2">
                        <span className="shrink-0 text-[0.65rem] font-medium uppercase tracking-[0.1em] text-(--color-ink-faint)">
                          Foto:
                        </span>
                        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                          {vehicleImages.map((url, i) => (
                            <button
                              key={url}
                              type="button"
                              onClick={() => setSocialMainIdx(i)}
                              className={`relative h-10 w-14 shrink-0 overflow-hidden rounded border-2 transition-all ${
                                i === socialMainIdx
                                  ? 'border-(--color-copper) opacity-100'
                                  : 'border-transparent opacity-50 hover:opacity-80'
                              }`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={url}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* ── Preview (protagonista) — click para ampliar ── */}
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setSocialLightboxOpen(true)}
                        className="group relative cursor-zoom-in overflow-hidden rounded-xl border border-(--color-line) shadow-md transition-shadow hover:shadow-lg"
                        style={{
                          width: socialPreviewW,
                          height: socialPreviewH,
                        }}
                        aria-label="Ver previsualización en grande"
                        title="Ver en grande"
                      >
                        <div
                          style={{
                            width: SOCIAL_W,
                            height: SOCIAL_H,
                            transform: `scale(${socialScale})`,
                            transformOrigin: 'top left',
                            pointerEvents: 'none',
                          }}
                        >
                          <SocialArtCard {...socialCardProps} />
                        </div>
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-all group-hover:bg-black/15 group-hover:opacity-100">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-(--color-ink) shadow">
                            <Maximize2 size={16} />
                          </span>
                        </div>
                      </button>
                    </div>

                    {/* ── Actions ── */}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleCopySocial}
                        disabled={copyingSocial}
                        className="btn btn-primary btn-sm flex-1"
                      >
                        {copyingSocial ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <ImageIcon size={13} />
                        )}
                        Copiar al portapapeles
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadSocial}
                        disabled={downloadingSocial}
                        className="btn btn-ghost btn-sm flex-1"
                      >
                        {downloadingSocial ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Download size={13} />
                        )}
                        Descargar
                      </button>
                    </div>

                    <p className="text-center text-xs text-(--color-ink-faint)">
                      {artFormat.width} × {artFormat.height} px ·{' '}
                      {artFormat.label}
                    </p>
                  </div>
                ) : vehicleImages.length === 0 ? (
                  <p className="py-8 text-center text-sm text-(--color-ink-faint)">
                    Este vehículo no tiene fotos cargadas.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {vehicleImages.map((url, i) => (
                        <div
                          key={url}
                          className="group relative overflow-hidden rounded-lg border border-(--color-line)"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={url}
                            alt={`Foto ${i + 1}`}
                            className="aspect-video w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => copyImageUrl(url)}
                            disabled={copyingImages}
                            title="Copiar imagen"
                            className="btn btn-primary btn-sm absolute right-1.5 bottom-1.5 opacity-0 transition-opacity group-hover:opacity-100 disabled:opacity-50"
                          >
                            <Copy size={12} /> Copiar
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyAllImages(vehicleImages)}
                      disabled={copyingImages}
                      className="btn btn-primary btn-sm w-full"
                    >
                      {copyingImages ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <ImageIcon size={13} />
                      )}
                      Copiar todas ({vehicleImages.length})
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Off-screen export card rendered for clipboard capture */}
      {renderForCopy &&
        typeof document !== 'undefined' &&
        createPortal(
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
            <div ref={exportRef}>
              <QuoteExportCard data={{ ...exportData, logoUrl: logoBase64 }} />
            </div>
          </div>,
          document.body,
        )}

      {/* Off-screen social art for full-res export */}
      {imageMode === 'social' &&
        typeof document !== 'undefined' &&
        createPortal(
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
            <div ref={socialExportRef}>
              <SocialArtCard {...socialCardProps} />
            </div>
          </div>,
          document.body,
        )}

      {open && socialLightboxOpen && (
        <SocialArtLightbox
          onClose={() => setSocialLightboxOpen(false)}
          cardProps={socialCardProps}
        />
      )}
    </>
  )
}
