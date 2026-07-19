'use client'

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { toPng } from 'html-to-image'
import { Modal } from '@/components/ui/modal'
import type { QuoteExportData } from '../quote-export'
import type { ShareableQuote } from '../quote-share'
import { type Network } from '../social'
import {
  buildVehicleText,
  formatForNetwork,
  buildShareUrl,
  parseWallClock,
  SHARE_ZONES,
  type ShareZoneKey,
} from '../share'
import { useCopyVehicle } from '../hooks/useCopyVehicle'
import {
  SocialArtCard,
  ART_FORMATS,
  type ArtType,
  type ArtFormat,
  type SocialArtCardProps,
} from '@/features/share/components/social-art-card'
import { SocialArtLightbox } from './social-art-lightbox'
import { fromZonedTime } from 'date-fns-tz'
import { TextTab } from './share-modal/text-tab'
import { ImageModeSwitcher } from './share-modal/image-mode-switcher'
import { ImageQuoteTab } from './share-modal/image-quote-tab'
import { ImageSocialTab } from './share-modal/image-social-tab'
import { ImagePhotosTab } from './share-modal/image-photos-tab'

type ActiveSelection = Network | 'raw'

export function ShareModal({
  open,
  onClose,
  quote,
  exportData,
  exportTemplate: ExportTemplate,
  titleText,
  defaultMode = 'cotizacion',
  advisor,
}: {
  open: boolean
  onClose: () => void
  quote: ShareableQuote
  exportData: QuoteExportData
  /** Tarjeta concreta del export (el diseño vive en el dominio que la usa). */
  exportTemplate: React.ComponentType<{ data: QuoteExportData }>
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
              <TextTab
                copartUrl={copartUrl}
                lot={quote.vehicle?.lot}
                isRaw={isRaw}
                select={select}
                generating={generating}
                activeSelection={activeSelection}
                isAiNetwork={isAiNetwork}
                generateFor={generateFor}
                zone={zone}
                setZone={setZone}
                text={text}
                handleTextChange={handleTextChange}
                aiInstruction={aiInstruction}
                setAiInstruction={setAiInstruction}
                aiLoading={aiLoading}
                runAi={runAi}
                copyCurrentText={copyCurrentText}
                handleShareTo={handleShareTo}
              />
            ) : (
              <div className="space-y-4">
                <ImageModeSwitcher
                  imageMode={imageMode}
                  setImageMode={setImageMode}
                />

                {imageMode === 'cotizacion' ? (
                  <ImageQuoteTab
                    imageRef={imageRef}
                    ExportTemplate={ExportTemplate}
                    exportData={exportData}
                    logoBase64={logoBase64}
                    copyImg={copyImg}
                    copying={copying}
                    handleDownloadImage={handleDownloadImage}
                    downloading={downloading}
                    vehicleId={quote.vehicle?.id}
                    onClose={onClose}
                  />
                ) : imageMode === 'social' ? (
                  <ImageSocialTab
                    copartUrl={copartUrl}
                    lot={quote.vehicle?.lot}
                    artType={artType}
                    setArtType={setArtType}
                    imageFit={imageFit}
                    setImageFit={setImageFit}
                    zone={zone}
                    setZone={setZone}
                    artFormat={artFormat}
                    setArtFormat={setArtFormat}
                    overrideEndAt={overrideEndAt}
                    setOverrideEndAt={setOverrideEndAt}
                    displayTz={displayTz}
                    vehicleImages={vehicleImages}
                    socialMainIdx={socialMainIdx}
                    setSocialMainIdx={setSocialMainIdx}
                    socialPreviewW={socialPreviewW}
                    socialPreviewH={socialPreviewH}
                    socialWidth={SOCIAL_W}
                    socialHeight={SOCIAL_H}
                    socialScale={socialScale}
                    setSocialLightboxOpen={setSocialLightboxOpen}
                    socialCardProps={socialCardProps}
                    handleCopySocial={handleCopySocial}
                    copyingSocial={copyingSocial}
                    handleDownloadSocial={handleDownloadSocial}
                    downloadingSocial={downloadingSocial}
                  />
                ) : (
                  <ImagePhotosTab
                    vehicleImages={vehicleImages}
                    copyImageUrl={copyImageUrl}
                    copyingImages={copyingImages}
                    copyAllImages={copyAllImages}
                  />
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
              <ExportTemplate data={{ ...exportData, logoUrl: logoBase64 }} />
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
