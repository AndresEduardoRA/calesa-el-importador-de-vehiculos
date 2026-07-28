'use client'

import { useState } from 'react'
import {
  AlignLeft,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
} from 'lucide-react'
import { BrandGlyph } from '../../components/brand-glyph'
import { AI_CHIPS, BRAND, NETWORK_ORDER, type Network } from '../../social'
import { isClipboardOnlyNetwork, SHARE_ZONES } from '../../share'
import type { ShareableQuote } from '../../quote-share'
import { useShareText } from '../hooks/use-share-text'

/**
 * Redactor de texto para compartir, dentro del editor.
 *
 * Misma funcionalidad que el tab de texto del `ShareModal` (texto base, copy por
 * red con IA, reescritura libre) con una UI de página: las redes se eligen en
 * tarjetas con nombre en vez de círculos sin etiqueta, el editor tiene sitio de
 * verdad y el asistente queda al lado en vez de debajo.
 */
export function TextComposer({
  quote,
  advisorName,
  copartUrl,
}: {
  quote: ShareableQuote
  advisorName: string | null
  copartUrl: string | null
}) {
  const share = useShareText(quote, advisorName)
  const [instruction, setInstruction] = useState('')

  const isRaw = share.selection === 'raw'
  const activeNetwork = isRaw ? null : (share.selection as Network)

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5 lg:grid-cols-[260px_1fr]">
      {/* ── Columna izquierda: qué se redacta ── */}
      <div className="space-y-4">
        <div>
          <p className="label mb-2">Formato</p>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => share.select('raw')}
              disabled={share.generating}
              className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${
                isRaw
                  ? 'border-(--color-copper) bg-(--color-copper-soft)'
                  : 'border-(--color-line) bg-(--color-surface-2) hover:border-(--color-line-strong)'
              }`}
            >
              <AlignLeft size={16} className="shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Ficha del vehículo</span>
                <span className="block text-xs text-(--color-ink-faint)">
                  Datos tal cual, sin IA
                </span>
              </span>
            </button>

            {NETWORK_ORDER.map((net) => (
              <button
                key={net}
                type="button"
                onClick={() => share.select(net)}
                disabled={share.generating}
                className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${
                  share.selection === net
                    ? 'border-(--color-copper) bg-(--color-copper-soft)'
                    : 'border-(--color-line) bg-(--color-surface-2) hover:border-(--color-line-strong)'
                }`}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                  {share.generating && share.selection === net ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <BrandGlyph
                      path={BRAND[net].path}
                      color={BRAND[net].color}
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{BRAND[net].label}</span>
                  <span className="block text-xs text-(--color-ink-faint)">
                    Redactado con IA
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {isRaw && (
          <div>
            <p className="label mb-2">Zona horaria de la subasta</p>
            <div className="flex flex-wrap gap-1">
              {SHARE_ZONES.map((z) => (
                <button
                  key={z.key}
                  type="button"
                  onClick={() => share.setZone(z.key)}
                  className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    share.zone === z.key
                      ? 'border-(--color-copper) bg-(--color-copper-soft) text-(--color-copper-dark)'
                      : 'border-(--color-line) text-(--color-ink-faint) hover:text-(--color-ink-soft)'
                  }`}
                >
                  {z.short}
                </button>
              ))}
            </div>
          </div>
        )}

        {copartUrl && (
          <a
            href={copartUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-xs text-(--color-copper) hover:underline"
          >
            Verificar fecha en Copart
            <ExternalLink size={12} />
          </a>
        )}
      </div>

      {/* ── Columna derecha: el texto y el asistente ── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="label mb-0">
            {isRaw ? 'Ficha del vehículo' : BRAND[activeNetwork!].label}
          </p>
          <div className="flex items-center gap-2">
            <span className="text-xs text-(--color-ink-faint)">
              {share.text.trim().length} caracteres
            </span>
            {activeNetwork && (
              <button
                type="button"
                onClick={share.regenerate}
                disabled={share.generating}
                title="Regenerar con IA"
                className="btn btn-icon"
              >
                <RefreshCw
                  size={14}
                  className={share.generating ? 'animate-spin' : ''}
                />
              </button>
            )}
          </div>
        </div>

        <textarea
          className="input min-h-72 w-full resize-y font-sans text-sm leading-relaxed"
          value={share.text}
          onChange={(e) => share.setText(e.target.value)}
          placeholder={
            share.generating
              ? 'Generando con IA…'
              : 'Tu mensaje aparecerá aquí…'
          }
          disabled={share.generating}
        />

        <div className="space-y-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-(--color-ink-soft)">
            <Sparkles size={13} /> Asistente IA
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              className="input flex-1 text-sm"
              placeholder="Pídele un cambio…"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  share.runAi(instruction)
                  setInstruction('')
                }
              }}
              disabled={share.aiLoading}
            />
            <button
              type="button"
              onClick={() => {
                share.runAi(instruction)
                setInstruction('')
              }}
              disabled={share.aiLoading || !instruction.trim()}
              className="btn btn-primary btn-sm"
            >
              {share.aiLoading ? (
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
                onClick={() => share.runAi(chip)}
                disabled={share.aiLoading}
                className="rounded-full border border-(--color-line) px-2.5 py-1 text-xs transition-colors hover:bg-(--color-surface) disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={share.copy}
            disabled={share.generating || !share.text.trim()}
            className="btn btn-primary btn-sm flex-1"
          >
            <Copy size={14} /> Copiar
          </button>
          {activeNetwork && (
            <button
              type="button"
              onClick={share.shareTo}
              disabled={share.generating || !share.text.trim()}
              className="btn btn-secondary btn-sm"
            >
              {isClipboardOnlyNetwork(activeNetwork) ? (
                <>
                  <Copy size={14} /> Copiar para {BRAND[activeNetwork].label}
                </>
              ) : (
                <>
                  <Share2 size={14} /> Compartir en {BRAND[activeNetwork].label}
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
