'use client'

import {
  Loader2,
  Send,
  Copy,
  Share2,
  ExternalLink,
  AlignLeft,
  Sparkles,
  RefreshCw,
} from 'lucide-react'
import { BRAND, NETWORK_ORDER, AI_CHIPS, type Network } from '../../social'
import { BrandGlyph } from '../brand-glyph'
import {
  SHARE_ZONES,
  isClipboardOnlyNetwork,
  type ShareZoneKey,
} from '../../share'

type ActiveSelection = Network | 'raw'

export function TextTab({
  copartUrl,
  lot,
  isRaw,
  select,
  generating,
  activeSelection,
  isAiNetwork,
  generateFor,
  zone,
  setZone,
  text,
  handleTextChange,
  aiInstruction,
  setAiInstruction,
  aiLoading,
  runAi,
  copyCurrentText,
  handleShareTo,
}: {
  copartUrl: string | null
  lot: string | null | undefined
  isRaw: boolean
  select: (sel: ActiveSelection) => void
  generating: boolean
  activeSelection: ActiveSelection
  isAiNetwork: boolean
  generateFor: (net: Network) => void
  zone: ShareZoneKey
  setZone: (z: ShareZoneKey) => void
  text: string
  handleTextChange: (value: string) => void
  aiInstruction: string
  setAiInstruction: (v: string) => void
  aiLoading: boolean
  runAi: (instruction: string) => void
  copyCurrentText: () => void
  handleShareTo: () => void
}) {
  return (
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
            {lot ? `Lote ${lot}` : 'Abrir lote'}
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
              isRaw ? 'text-(--color-copper)' : 'text-(--color-ink-soft)'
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
              <BrandGlyph path={BRAND[net].path} color={BRAND[net].color} />
            )}
          </button>
        ))}

        {/* Regenerate — only for AI networks */}
        {isAiNetwork && (
          <button
            type="button"
            onClick={() => void generateFor(activeSelection as Network)}
            disabled={generating}
            title="Regenerar con IA"
            aria-label="Regenerar con IA"
            className="ml-auto flex h-10 w-10 items-center justify-center rounded-full border border-(--color-line) transition-colors hover:bg-(--color-surface-2) disabled:opacity-50"
          >
            <RefreshCw size={16} className={generating ? 'animate-spin' : ''} />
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
          generating ? 'Generando con IA…' : 'Tu mensaje aparecerá aquí…'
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
            {isClipboardOnlyNetwork(activeSelection as Network) ? (
              <>
                <Copy size={14} /> Copiar para{' '}
                {BRAND[activeSelection as Network].label}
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
  )
}
