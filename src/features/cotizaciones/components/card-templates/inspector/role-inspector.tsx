'use client'

import { useState } from 'react'
import {
  addressKey,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import { updateStyle } from '@/features/cotizaciones/lib/card-templates/edit-ops'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type {
  CellStyle,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { Row, Section } from './content-section'
import { roleUsageAddresses } from './usage-counts'

const WRAP_LABEL: Record<'unset' | 'true' | 'false', string> = {
  unset: 'sin fijar',
  true: 'ajusta',
  false: 'no ajusta',
}

const FONT_WEIGHTS = [400, 700, 800, 900] as const
const ALIGNS = ['left', 'center', 'right'] as const

function wrapKey(style: CellStyle): 'unset' | 'true' | 'false' {
  return style.wrap === undefined ? 'unset' : style.wrap ? 'true' : 'false'
}

/** §4.c, fila `role`: fondo, texto, tamaño, peso y alineación — las cinco
 *  propiedades que ya editaba `palette-panel.tsx`. El ajuste de línea queda
 *  de solo lectura: es capacidad NUEVA (decisión de §12.8, caso 5 de §10),
 *  no algo que había que migrar del panel, y llega recién en el commit 13.
 *  "Clic recorre" (§4.c): cada clic selecciona la siguiente celda que lo
 *  usa. Sin `edit`: sólo lectura, como antes. */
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
            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="text-(--color-ink-faint)">Fondo</span>
              <select
                className="select"
                value={style.bg}
                onChange={(e) => patch({ bg: e.target.value })}
              >
                {Object.keys(definition.palette).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="text-(--color-ink-faint)">Texto</span>
              <select
                className="select"
                value={style.fg}
                onChange={(e) => patch({ fg: e.target.value })}
              >
                {Object.keys(definition.palette).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="text-(--color-ink-faint)">Tamaño</span>
              <input
                type="number"
                className="input w-20"
                min={10}
                max={28}
                value={style.fontSize}
                onChange={(e) => patch({ fontSize: Number(e.target.value) })}
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="text-(--color-ink-faint)">Peso</span>
              <select
                className="select"
                value={style.fontWeight}
                onChange={(e) =>
                  patch({
                    fontWeight: Number(
                      e.target.value,
                    ) as (typeof FONT_WEIGHTS)[number],
                  })
                }
              >
                {FONT_WEIGHTS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="text-(--color-ink-faint)">Alineación</span>
              <select
                className="select"
                value={style.align}
                onChange={(e) =>
                  patch({ align: e.target.value as (typeof ALIGNS)[number] })
                }
              >
                {ALIGNS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <Row label="Fondo" value={style.bg} mono />
            <Row label="Texto" value={style.fg} mono />
            <Row label="Tamaño" value={`${style.fontSize}px`} mono />
            <Row label="Peso" value={String(style.fontWeight)} mono />
            <Row label="Alineación" value={style.align} mono />
          </>
        )}
        <Row label="Ajuste de línea" value={WRAP_LABEL[wrapKey(style)]} />
        {style.tabularNums && <Row label="Números tabulares" value="sí" />}
        {style.letterSpacing != null && (
          <Row label="Espaciado de letras" value={style.letterSpacing} mono />
        )}
      </Section>
      <button
        type="button"
        onClick={goToNextUsage}
        disabled={usages.length === 0}
        className="btn btn-ghost btn-sm disabled:opacity-40"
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
