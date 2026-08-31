'use client'

import {
  CHINA_FIELD_GROUPS,
  CHINA_FIELD_META,
  USA_FIELD_GROUPS,
  USA_FIELD_META,
  isSharedFormulaKey,
  type FormulaFieldMeta,
} from '@/features/configuracion/lib/quote-formula'
import { IMPORT_SOURCE_LABEL } from '@/features/cotizaciones/constants'

const GROUPS_BY_SOURCE = { usa: USA_FIELD_GROUPS, china: CHINA_FIELD_GROUPS }
const META_BY_SOURCE = { usa: USA_FIELD_META, china: CHINA_FIELD_META }
const OTHER_SHARED_SOURCE = { usa: 'china', china: 'usa' } as const

function toInputValue(n: number, format: FormulaFieldMeta['format']) {
  // Redondeo sólo de PRESENTACIÓN: `0.1494 * 100` es `14.940000000000001` en
  // punto flotante — el valor guardado no cambia, sólo lo que se ve en el
  // input mientras no se toca.
  return format === 'pct'
    ? String(Math.round(n * 100 * 1e6) / 1e6)
    : String(Math.round(n * 1e6) / 1e6)
}

function fromInputValue(s: string, format: FormulaFieldMeta['format']) {
  const n = Number(s)
  if (!Number.isFinite(n)) {
    return null
  }
  return format === 'pct' ? n / 100 : n
}

/**
 * Editor del borrador único de un origen (USA o China — Oficina nunca llega
 * acá, ver `OfficeEmptyState`). Los params se agrupan por sección
 * (docs/formulas-versionadas.md §9) y cada clave de las 12 compartidas avisa
 * inline que el otro origen tiene su propio valor independiente: es la
 * capacidad nueva del versionado y también su forma más probable de
 * confusión.
 */
export function FormulaEditor({
  source,
  values,
  onChange,
  disabled,
}: {
  source: 'usa' | 'china'
  values: Record<string, number>
  onChange: (key: string, value: number) => void
  disabled?: boolean
}) {
  const groups = GROUPS_BY_SOURCE[source]
  const meta = META_BY_SOURCE[source] as Record<string, FormulaFieldMeta>
  const otherLabel = IMPORT_SOURCE_LABEL[OTHER_SHARED_SOURCE[source]]

  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
            {group.title}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {group.keys.map((key) => {
              const m = meta[key] as FormulaFieldMeta
              const shared = isSharedFormulaKey(key)
              return (
                <label key={key} className="block text-sm">
                  <span className="mb-1 flex items-center gap-1 text-xs font-medium text-(--color-ink-soft)">
                    {m.label}
                    {m.format === 'pct' && ' (%)'}
                  </span>
                  <span className="mb-1 block text-[11px] text-(--color-ink-faint)">
                    {m.description}
                  </span>
                  <input
                    type="number"
                    step={
                      m.format === 'pct' ? 0.01 : m.format === 'raw' ? 0.01 : 1
                    }
                    disabled={disabled}
                    value={toInputValue(values[key] ?? 0, m.format)}
                    onChange={(e) => {
                      const v = fromInputValue(e.target.value, m.format)
                      if (v != null) {
                        onChange(key, v)
                      }
                    }}
                    className="input tabular w-full disabled:opacity-50"
                  />
                  {shared && (
                    <span className="mt-1 block text-[11px] text-(--color-ink-faint)">
                      También existe en {otherLabel}, con su propio valor —
                      cambiarlo acá no lo mueve allá.
                    </span>
                  )}
                </label>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
