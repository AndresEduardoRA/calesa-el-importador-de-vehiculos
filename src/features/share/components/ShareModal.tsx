'use client'

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { Wand2 } from 'lucide-react'
import { toast } from 'sonner'
import { toPng } from 'html-to-image'
import { Modal } from '@/components/ui/modal'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { QuoteExportData } from '../quote-export'
import type { ShareableQuote, SharePair } from '../quote-share'
import { BRAND, type Network } from '../social'
import {
  buildVehicleText,
  formatForNetwork,
  buildShareUrl,
  type ShareZoneKey,
} from '../share'
import { useCopyVehicle } from '../hooks/useCopyVehicle'
import { TextTab } from './share-modal/text-tab'
import { ImageModeSwitcher } from './share-modal/image-mode-switcher'
import { ImageQuoteTab } from './share-modal/image-quote-tab'
import { ExportCards } from './share-modal/export-cards'
import { ImagePhotosTab } from './share-modal/image-photos-tab'

type ActiveSelection = Network | 'raw'

/** Qué versión de una pareja se comparte: las dos, o la `0`/`1` de `SharePair.versions`. */
type PairChoice = 'both' | 0 | 1

/** La cotización cuyo texto se arma para la opción elegida (sin pareja, siempre la abierta). */
function quoteForChoice(
  quote: ShareableQuote,
  pair: SharePair | undefined,
  choice: PairChoice,
): ShareableQuote {
  if (!pair) {
    return quote
  }
  return choice === 'both'
    ? { ...quote, summary: pair.bothSummary }
    : pair.versions[choice].quote
}

export function ShareModal({
  open,
  onClose,
  quote,
  exportData,
  exportTemplate: ExportTemplate,
  titleText,
  defaultMode = 'cotizacion',
  advisor,
  linkedVehiclePending = false,
  pair,
}: {
  open: boolean
  onClose: () => void
  quote: ShareableQuote
  exportData: QuoteExportData
  /** Tarjeta concreta del export (el diseño vive en el dominio que la usa). */
  exportTemplate: React.ComponentType<{ data: QuoteExportData }>
  titleText?: string | undefined
  defaultMode?: 'cotizacion' | 'fotos' | undefined
  advisor?: { name: string | null; phone: string | null } | null | undefined
  /** Las fotos/características del vehículo de catálogo se están pidiendo. */
  linkedVehiclePending?: boolean | undefined
  /**
   * La pareja de la cotización abierta (dealer 20/40 pies): con ella aparece el
   * selector «Las dos · …» y la imagen y el texto siguen la opción elegida. Sin
   * ella el modal es el de siempre, sin selector. `quote`/`exportData` siguen
   * siendo la cotización abierta (el editor se abre sobre ella).
   */
  pair?: SharePair | undefined
}) {
  const [shareTab, setShareTab] = useState<'texto' | 'imagen'>('imagen')
  const [imageMode, setImageMode] = useState<'cotizacion' | 'fotos'>(
    defaultMode,
  )
  // Con pareja, «Las dos» al abrir, cada vez.
  const [pairChoice, setPairChoice] = useState<PairChoice>('both')

  // Zona horaria del texto base.
  const [zone, setZone] = useState<ShareZoneKey>('bolivia')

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
  } = useCopyVehicle(quote)

  const vehicleText = useMemo(
    () =>
      buildVehicleText(
        quoteForChoice(quote, pair, pairChoice),
        zone,
        advisor?.name ?? null,
      ),
    [quote, pair, pairChoice, zone, advisor?.name],
  )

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
      setActiveSelection('raw')
      setText(vehicleText)
      setImageMode(defaultMode)
      setPairChoice('both')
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
      return quote.linkedVehicle?.photos ?? []
    }
    return [
      v.image_url,
      v.image_url_2,
      v.image_url_3,
      v.image_url_4,
      v.image_url_5,
    ].filter((u): u is string => typeof u === 'string' && u.trim() !== '')
  }, [quote.vehicle, quote.linkedVehicle])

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

  /**
   * Cambia la versión que se comparte. El texto de IA que hubiera era de la
   * opción anterior, así que se vuelve al texto base de la nueva.
   */
  function selectPairChoice(choice: PairChoice) {
    if (choice === pairChoice || generating) {
      return
    }
    const next = buildVehicleText(
      quoteForChoice(quote, pair, choice),
      zone,
      advisor?.name ?? null,
    )
    setPairChoice(choice)
    setActiveSelection('raw')
    setText(next)
    cacheRef.current = { raw: next }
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
        toast.success(
          `Texto copiado. Pégalo en ${BRAND[activeSelection].label}.`,
        )
      } catch {
        toast.error('No se pudo copiar el texto')
      }
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  // Las tarjetas que entran en la imagen: la abierta, o las que eligió el selector de la pareja.
  const activeExports: readonly QuoteExportData[] = !pair
    ? [exportData]
    : pairChoice === 'both'
      ? pair.versions.map((v) => v.exportData)
      : [pair.versions[pairChoice].exportData]
  // El nombre del PNG distingue la opción («… · 20 y 40 pies»); sin pareja no cambia.
  const fileSuffix = !pair
    ? ''
    : ` · ${pairChoice === 'both' ? pair.bothLabel : pair.versions[pairChoice].label}`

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
      link.download = `${titleText ?? 'cotizacion'}${fileSuffix}.png`
      link.href = dataUrl
      link.click()
    } catch {
      toast.error('No se pudo descargar la imagen')
    } finally {
      setDownloading(false)
    }
  }

  const isRaw = activeSelection === 'raw'
  const isAiNetwork = !isRaw

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Compartir"
        maxWidth="max-w-[996.5px]"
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
            {pair && !(shareTab === 'imagen' && imageMode === 'fotos') && (
              <SegmentedControl
                ariaLabel="Versión a compartir"
                className="mb-3"
                value={String(pairChoice)}
                options={[
                  { value: 'both', label: 'Las dos' },
                  ...pair.versions.map((v, i) => ({
                    value: String(i),
                    label: v.label,
                  })),
                ]}
                onChange={(v) =>
                  selectPairChoice(v === 'both' ? 'both' : v === '0' ? 0 : 1)
                }
              />
            )}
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
                    exports={activeExports}
                    logoBase64={logoBase64}
                    copyImg={copyImg}
                    copying={copying}
                    handleDownloadImage={handleDownloadImage}
                    downloading={downloading}
                    vehicleId={quote.vehicle?.id}
                    onClose={onClose}
                  />
                ) : (
                  <ImagePhotosTab
                    vehicleImages={vehicleImages}
                    loading={linkedVehiclePending}
                    copyImageUrl={copyImageUrl}
                    copyingImages={copyingImages}
                  />
                )}

                {/*
                  El arte social ya no se hace aquí: se compone en el editor,
                  que es una página propia. No se arrastra nada del estado del
                  modal — el editor abre la misma cotización por su id.
                */}
                <Link
                  href={`/compartir/${quote.id}`}
                  className="btn btn-secondary w-full gap-1.5"
                >
                  <Wand2 size={14} /> Abrir editor de imagen
                </Link>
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
              <ExportCards
                ExportTemplate={ExportTemplate}
                exports={activeExports}
                logoUrl={logoBase64}
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
