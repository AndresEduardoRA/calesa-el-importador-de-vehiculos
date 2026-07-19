'use client'

import {
  Loader2,
  Image as ImageIcon,
  Download,
  ExternalLink,
  Maximize2,
} from 'lucide-react'
import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { SHARE_ZONES, type ShareZoneKey } from '../../share'
import {
  SocialArtCard,
  ART_FORMATS,
  type ArtType,
  type ArtFormat,
  type SocialArtCardProps,
} from '@/features/share/components/social-art-card'

export function ImageSocialTab({
  copartUrl,
  lot,
  artType,
  setArtType,
  imageFit,
  setImageFit,
  zone,
  setZone,
  artFormat,
  setArtFormat,
  overrideEndAt,
  setOverrideEndAt,
  displayTz,
  vehicleImages,
  socialMainIdx,
  setSocialMainIdx,
  socialPreviewW,
  socialPreviewH,
  socialWidth,
  socialHeight,
  socialScale,
  setSocialLightboxOpen,
  socialCardProps,
  handleCopySocial,
  copyingSocial,
  handleDownloadSocial,
  downloadingSocial,
}: {
  copartUrl: string | null
  lot: string | null | undefined
  artType: ArtType
  setArtType: (t: ArtType) => void
  imageFit: 'cover' | 'contain'
  setImageFit: (f: 'cover' | 'contain') => void
  zone: ShareZoneKey
  setZone: (z: ShareZoneKey) => void
  artFormat: ArtFormat
  setArtFormat: (f: ArtFormat) => void
  overrideEndAt: Date | null
  setOverrideEndAt: (d: Date | null) => void
  displayTz: string
  vehicleImages: string[]
  socialMainIdx: number
  setSocialMainIdx: (i: number) => void
  socialPreviewW: number
  socialPreviewH: number
  socialWidth: number
  socialHeight: number
  socialScale: number
  setSocialLightboxOpen: (open: boolean) => void
  socialCardProps: SocialArtCardProps
  handleCopySocial: () => void
  copyingSocial: boolean
  handleDownloadSocial: () => void
  downloadingSocial: boolean
}) {
  return (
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
            {lot ? `Lote ${lot}` : 'Abrir lote'}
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
            const theme = artType.endsWith('-light') ? 'light' : 'bg'
            return (
              <button
                key={layout}
                type="button"
                onClick={() => setArtType(`${layout}-${theme}` as ArtType)}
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
            value={overrideEndAt ? toZonedTime(overrideEndAt, displayTz) : null}
            onChange={(d) =>
              setOverrideEndAt(d ? fromZonedTime(d, displayTz) : null)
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
                <img src={url} alt="" className="h-full w-full object-cover" />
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
              width: socialWidth,
              height: socialHeight,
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
        {artFormat.width} × {artFormat.height} px · {artFormat.label}
      </p>
    </div>
  )
}
