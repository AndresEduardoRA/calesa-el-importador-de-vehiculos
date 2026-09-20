'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Download, Image as ImageIcon, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { boliviaToday } from '@/lib/dates'
import {
  buildRateCardPng,
  formatRateBs,
  formatRateCardDate,
  type RateCardFormat,
  type RateCardTheme,
} from '@/features/configuracion/lib/rate-card-image'
import {
  copyBlobToClipboard,
  createLatestRequestGuard,
  COPY_FAILED_MESSAGE,
  COPY_UNSUPPORTED_MESSAGE,
} from '@/features/configuracion/lib/rate-card-share'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'

/**
 * Vista "Compartir con clientes" del tipo de cambio: preview real del PNG de
 * `buildRateCardPng` + toggles de formato/estilo + copiar/descargar.
 *
 * No es dueña del tipo de cambio en sí (lo recibe por props de
 * `DollarInputs`, que conserva `oficial`/`paralelo` al volver atrás) — solo
 * orquesta la generación de la imagen y las acciones de compartir.
 *
 * La tarjeta muestra **siempre** dólar oficial y paralelo, sin importar el
 * `exchange_mode` configurado: es material para el cliente y los dos valores
 * son los que él espera ver.
 */
export function RateCardShareView({
  oficial,
  paralelo,
  labels = FALLBACK_QUOTE_EXCHANGE_LABELS,
  onBack,
}: {
  oficial: number
  paralelo: number
  labels?: QuoteExchangeLabels
  /** Sin ella, no hay flecha de "volver" — el caso del asesor, que llega
   * directo a esta vista y no tiene un formulario de edición al que volver. */
  onBack?: () => void
}) {
  const [format, setFormat] = useState<RateCardFormat>('square')
  const [theme, setTheme] = useState<RateCardTheme>('light')
  const [blob, setBlob] = useState<Blob | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [copying, setCopying] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const guardRef = useRef(createLatestRequestGuard())
  const previewUrlRef = useRef<string | null>(null)

  // `loading` se DERIVA (no es un setState al inicio del efecto — eso
  // dispara cascading renders): mientras `appliedKey` no coincida con la
  // combinación vigente de props/toggles, la preview está desactualizada.
  const currentKey = `${oficial}|${paralelo}|${labels.official}|${labels.blue}|${format}|${theme}`
  const [appliedKey, setAppliedKey] = useState<string | null>(null)
  const loading = appliedKey !== currentKey

  // Regenera al cambiar formato/estilo. `guardRef` descarta el resultado si
  // llega fuera de orden (un toggle rápido no debe dejar pegada una preview
  // vieja).
  useEffect(() => {
    const requestId = guardRef.current.start()
    const key = currentKey
    buildRateCardPng({ oficial, paralelo, format, theme, mode: 'both', labels })
      .then((nextBlob) => {
        if (!guardRef.current.isCurrent(requestId)) {
          return
        }
        const url = URL.createObjectURL(nextBlob)
        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current)
        }
        previewUrlRef.current = url
        setBlob(nextBlob)
        setPreviewUrl(url)
        setAppliedKey(key)
      })
      .catch(() => {
        if (!guardRef.current.isCurrent(requestId)) {
          return
        }
        setAppliedKey(key)
        toast.error('No se pudo generar la imagen del tipo de cambio')
      })
  }, [oficial, paralelo, format, theme, labels, currentKey])

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
      }
    }
  }, [])

  async function handleCopy() {
    if (copying || loading || !blob) {
      return
    }
    setCopying(true)
    const result = await copyBlobToClipboard(blob)
    setCopying(false)
    if (result.ok) {
      toast.success('Imagen copiada')
      return
    }
    toast.error(
      result.reason === 'unsupported'
        ? COPY_UNSUPPORTED_MESSAGE
        : COPY_FAILED_MESSAGE,
    )
  }

  function handleDownload() {
    if (downloading || loading || !blob) {
      return
    }
    setDownloading(true)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `tipo-de-cambio-${boliviaToday()}.png`
    link.click()
    setTimeout(() => {
      URL.revokeObjectURL(url)
      setDownloading(false)
    }, 150)
  }

  async function handleCopyText() {
    const date = formatRateCardDate(new Date())
    const text = `Tipo de cambio ${date} / Dólar ${labels.official}: Bs ${formatRateBs(oficial)} / Dólar ${labels.blue}: Bs ${formatRateBs(paralelo)}`
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Texto copiado')
    } catch {
      toast.error('No se pudo copiar el texto')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="btn btn-ghost btn-sm"
            aria-label="Volver"
          >
            <ArrowLeft size={14} />
          </button>
        )}
        <h3 className="font-semibold">Compartir con clientes</h3>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="relative w-[200px] shrink-0 overflow-hidden rounded-lg border border-(--color-line) bg-(--color-surface-2)">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Vista previa del tipo de cambio"
              className="block h-auto w-full"
              style={loading ? { opacity: 0.5 } : undefined}
            />
          ) : (
            <div className="flex h-[200px] items-center justify-center">
              <Loader2
                className="animate-spin text-(--color-ink-faint)"
                size={24}
              />
            </div>
          )}
          {loading && previewUrl && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2
                className="animate-spin text-(--color-ink-faint)"
                size={20}
              />
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-3">
          <div>
            <span className="mb-1 block text-xs font-medium text-(--color-ink-faint)">
              Formato
            </span>
            <SegmentedControl
              ariaLabel="Formato"
              size="sm"
              options={[
                { value: 'square', label: 'Cuadrado' },
                { value: 'story', label: 'Historia' },
              ]}
              value={format}
              onChange={(value) => setFormat(value as RateCardFormat)}
            />
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-(--color-ink-faint)">
              Estilo
            </span>
            <SegmentedControl
              ariaLabel="Estilo"
              size="sm"
              options={[
                { value: 'light', label: 'Claro' },
                { value: 'dark', label: 'Oscuro' },
              ]}
              value={theme}
              onChange={(value) => setTheme(value as RateCardTheme)}
            />
          </div>

          <div className="mt-1 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleCopy}
              disabled={loading || copying || !blob}
              className="btn btn-primary"
            >
              {copying ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <ImageIcon size={14} />
              )}
              Copiar imagen
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={loading || downloading || !blob}
              className="btn btn-secondary"
            >
              {downloading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              Descargar PNG
            </button>
            <button
              type="button"
              onClick={handleCopyText}
              className="btn btn-link btn-sm self-start"
            >
              Copiar solo el texto
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
