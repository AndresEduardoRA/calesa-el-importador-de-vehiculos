'use client'

import { useState } from 'react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import {
  addressKey,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import {
  setStyleWrap,
  updateStyle,
} from '@/features/cotizaciones/lib/card-templates/edit-ops'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type {
  CellStyle,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { ColorSwatches } from '../card-template-field-controls'
import { Row, Section } from './content-section'
import { roleUsageAddresses } from './usage-counts'

const WRAP_LABEL: Record<'unset' | 'true' | 'false', string> = {
  unset: 'sin fijar',
  true: 'ajusta',
  false: 'no ajusta',
}
const WRAP_OPTIONS = [
  { value: 'unset', label: 'Sin fijar' },
  { value: 'true', label: 'Ajusta' },
  { value: 'false', label: 'No ajusta' },
]

const FONT_WEIGHTS = [400, 700, 800, 900] as const
const ALIGN_OPTIONS = [
  { value: 'left', label: 'Izq.' },
  { value: 'center', label: 'Centro' },
  { value: 'right', label: 'Der.' },
]

function wrapKey(style: CellStyle): 'unset' | 'true' | 'false' {
  return style.wrap === undefined ? 'unset' : style.wrap ? 'true' : 'false'
}

/** §4.c, fila `role`: fondo, texto, tamaño, peso, alineación y ajuste de
 *  línea. Las cinco primeras ya las editaba `palette-panel.tsx`; el ajuste
 *  de línea es capacidad NUEVA (decisión de §12.8, caso 5 de §10) — llega
 *  en el commit 13, la salida de "ajustar línea en su rol" desde una celda
 *  que desborda. "Clic recorre" (§4.c): cada clic selecciona la siguiente
 *  celda que lo usa. Sin `edit`: sólo lectura, como antes. */
export function RoleInspector({
  definition,
  styleId,
  style,
  onSelect,
  edit,
}: {
  definition: QuoteCardDefinition
  styleId: string
  style: CellStyle
  onSelect: (address: NodeAddress) => void
  edit?: EditCardDefinition
}) {
  const usages = roleUsageAddresses(definition, styleId)
  const [cursor, setCursor] = useState(0)

  function goToNextUsage() {
    if (usages.length === 0) {
      return
    }
    const next = usages[cursor % usages.length]!
    onSelect(next)
    setCursor((c) => (c + 1) % usages.length)
  }

  function patch(next: Partial<CellStyle>) {
    edit!((d) => updateStyle(d, styleId, next), { label: `rol «${styleId}»` })
  }

  return (
    <div className="space-y-3">
      <Section title="Estilo">
        {edit ? (
          <>
            <div className="space-y-1">
              <span className="text-xs text-(--color-ink-faint)">Fondo</span>
              <ColorSwatches
                palette={definition.palette}
                value={style.bg}
                onChange={(bg) => bg != null && patch({ bg })}
              />
            </div>
            <div className="space-y-1">
              <span className="text-xs text-(--color-ink-faint)">Texto</span>
              <ColorSwatches
                palette={definition.palette}
                value={style.fg}
                onChange={(fg) => fg != null && patch({ fg })}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-xs text-(--color-ink-faint)">
                Tamaño
              </span>
              <input
                type="range"
                className="flex-1 accent-(--color-copper)"
                min={10}
                max={28}
                step={0.5}
                value={style.fontSize}
                onChange={(e) => patch({ fontSize: Number(e.target.value) })}
              />
              <span className="w-10 text-right font-mono text-xs text-(--color-ink-soft)">
                {style.fontSize}
              </span>
            </div>
            <div className="space-y-1">
              <span className="text-xs text-(--color-ink-faint)">Peso</span>
              <SegmentedControl
                ariaLabel="Peso"
                size="sm"
                options={FONT_WEIGHTS.map((w) => ({
                  value: String(w),
                  label: String(w),
                }))}
                value={String(style.fontWeight)}
                onChange={(w) =>
                  patch({
                    fontWeight: Number(w) as (typeof FONT_WEIGHTS)[number],
                  })
                }
              />
            </div>
            <div className="space-y-1">
              <span className="text-xs text-(--color-ink-faint)">
                Alineación
              </span>
              <SegmentedControl
                ariaLabel="Alineación"
                size="sm"
                options={ALIGN_OPTIONS}
                value={style.align}
                onChange={(a) => patch({ align: a as CellStyle['align'] })}
              />
            </div>
            <div className="space-y-1">
              <span className="text-xs text-(--color-ink-faint)">
                Ajuste de línea
              </span>
              <SegmentedControl
                ariaLabel="Ajuste de línea"
                size="sm"
                options={WRAP_OPTIONS}
                value={wrapKey(style)}
                onChange={(v) =>
                  edit!(
                    (d) =>
                      setStyleWrap(
                        d,
                        styleId,
                        v === 'unset' ? undefined : v === 'true',
                      ),
                    { label: `ajuste de línea del rol «${styleId}»` },
                  )
                }
              />
            </div>
          </>
        ) : (
          <>
            <Row label="Fondo" value={style.bg} mono />
            <Row label="Texto" value={style.fg} mono />
            <Row label="Tamaño" value={`${style.fontSize}px`} mono />
            <Row label="Peso" value={String(style.fontWeight)} mono />
            <Row label="Alineación" value={style.align} mono />
            <Row label="Ajuste de línea" value={WRAP_LABEL[wrapKey(style)]} />
          </>
        )}
        {style.tabularNums && <Row label="Números tabulares" value="sí" />}
        {style.borderWidth != null && (
          <Row label="Grosor del borde" value={`${style.borderWidth} px`} />
        )}
        {style.letterSpacing != null && (
          <Row label="Espaciado de letras" value={style.letterSpacing} mono />
        )}
      </Section>
      <button
        type="button"
        onClick={goToNextUsage}
        disabled={usages.length === 0}
        className="btn btn-ghost btn-sm h-11 disabled:opacity-40 lg:h-auto"
      >
        Lo usan {usages.length} celda{usages.length === 1 ? '' : 's'} — ir a la
        siguiente
      </button>
      {usages.length > 0 && (
        <ul className="max-h-32 space-y-0.5 overflow-y-auto text-[11px] text-(--color-ink-faint)">
          {usages.map((a) => (
            <li key={addressKey(a)}>{addressKey(a)}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
