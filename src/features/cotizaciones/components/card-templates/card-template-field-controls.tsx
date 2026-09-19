'use client'

import { useRef } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { cn } from '@/lib/utils'
import {
  ROLE_SWATCH_FALLBACK_HEX,
  SWATCH_FALLBACK_HEX,
  normalizeHexColor,
} from '@/features/cotizaciones/lib/card-templates/palette-defaults'
import type {
  ColorToken,
  ColumnId,
  Content,
  HideRule,
  Lookup,
  QuoteCardColumn,
  QuoteCardDefinition,
  StyleId,
  ValueFormat,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'

/**
 * Controles chicos y reusables del editor de plantillas: nada acá conoce
 * `groups`/`header`/`totals` — sólo edita el pedazo de `Cell`/`Content`/
 * `HideRule` que le pasan. Los paneles grandes (columnas, grupos, totales…)
 * componen estos.
 */

const FORMAT_LABEL: Record<ValueFormat, string> = {
  'usd-suffix': '12.345 $ (dólares, sufijo)',
  'usd-prefix': '$12.345 (dólares, prefijo)',
  'bob-prefix': 'Bs12.345 (bolivianos)',
  rate: '9.60 (tipo de cambio, 2 decimales)',
  integer: '12.345 (entero)',
}

const HIDE_RULE_LABEL: Record<HideRule['kind'], string> = {
  zero: 'Ocultar si vale 0 (o falta)',
  absent: 'Ocultar si la variable no está en el contexto',
  flagFalse: 'Ocultar si la bandera es falsa',
  flagTrue: 'Ocultar si la bandera es verdadera',
}

export { normalizeHexColor }

export function VariableSelect({
  variables,
  value,
  onChange,
}: {
  variables: Record<string, CardVariableMeta>
  value: string
  onChange: (v: string) => void
}) {
  const known = value in variables
  return (
    <select
      className="select h-11 lg:h-auto"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {!known && value && <option value={value}>{value} (desconocida)</option>}
      {Object.entries(variables).map(([key, meta]) => (
        <option key={key} value={key}>
          {meta.label} — {key}
        </option>
      ))}
    </select>
  )
}

export function FormatSelect({
  value,
  onChange,
}: {
  value: ValueFormat
  onChange: (v: ValueFormat) => void
}) {
  return (
    <select
      className="select h-11 lg:h-auto"
      value={value}
      onChange={(e) => onChange(e.target.value as ValueFormat)}
    >
      {(Object.keys(FORMAT_LABEL) as ValueFormat[]).map((f) => (
        <option key={f} value={f}>
          {FORMAT_LABEL[f]}
        </option>
      ))}
    </select>
  )
}

export function ColumnSelect({
  columns,
  value,
  onChange,
}: {
  columns: QuoteCardColumn[]
  value: ColumnId
  onChange: (v: ColumnId) => void
}) {
  return (
    <select
      className="select h-11 lg:h-auto"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {columns.map((c) => (
        <option key={c.id} value={c.id}>
          {c.label}
        </option>
      ))}
    </select>
  )
}

/** `span: [desde, hasta] | 'all'` — el punto del esquema donde nunca hay un
 *  colSpan numérico a mano (docs/plantillas-cotizacion.md §3.1). */
export function SpanEditor({
  columns,
  value,
  onChange,
}: {
  columns: QuoteCardColumn[]
  value: [ColumnId, ColumnId] | 'all'
  onChange: (v: [ColumnId, ColumnId] | 'all') => void
}) {
  const isAll = value === 'all'
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex min-h-11 items-center gap-1.5 text-xs text-(--color-ink-soft) lg:min-h-0">
        <input
          type="checkbox"
          checked={isAll}
          onChange={(e) =>
            onChange(
              e.target.checked ? 'all' : [columns[0]!.id, columns[0]!.id],
            )
          }
        />
        Todas las columnas
      </label>
      {!isAll && (
        <>
          <span className="text-xs text-(--color-ink-faint)">desde</span>
          <ColumnSelect
            columns={columns}
            value={value[0]}
            onChange={(v) => onChange([v, value[1]])}
          />
          <span className="text-xs text-(--color-ink-faint)">hasta</span>
          <ColumnSelect
            columns={columns}
            value={value[1]}
            onChange={(v) => onChange([value[0], v])}
          />
        </>
      )}
    </div>
  )
}

export function ColorTokenSelect({
  palette,
  value,
  onChange,
}: {
  palette: Record<ColorToken, `#${string}`>
  value: ColorToken
  onChange: (v: ColorToken) => void
}) {
  const known = value in palette
  return (
    <div className="flex items-center gap-1.5">
      <span
        className="h-4 w-4 shrink-0 rounded border border-(--color-line)"
        style={{ background: palette[value] ?? SWATCH_FALLBACK_HEX }}
      />
      <select
        className="select h-11 lg:h-auto"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {!known && value && (
          <option value={value}>{value} (desconocido)</option>
        )}
        {Object.entries(palette).map(([token, hex]) => (
          <option key={token} value={token} style={{ background: hex }}>
            {token}
          </option>
        ))}
      </select>
    </div>
  )
}

export function StyleSelect({
  styles,
  palette,
  value,
  onChange,
}: {
  styles: QuoteCardDefinition['styles']
  palette: Record<ColorToken, `#${string}`>
  value: StyleId
  onChange: (v: StyleId) => void
}) {
  const known = value in styles
  return (
    <div className="flex items-center gap-1.5">
      <span
        className="h-4 w-4 shrink-0 rounded border border-(--color-line)"
        style={{
          background: styles[value]
            ? palette[styles[value].bg]
            : ROLE_SWATCH_FALLBACK_HEX,
        }}
      />
      <select
        className="select h-11 lg:h-auto"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {!known && value && (
          <option value={value}>{value} (desconocido)</option>
        )}
        {Object.keys(styles).map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Muestras de color (§4.c, §9.b): una ficha «auto»/«sin banda» — vacía el
 *  valor, hereda lo que corresponda — más un cuadrado de 26px por color de
 *  la paleta, con anillo copper en el activo. Reemplaza al par
 *  checkbox+`<select>` de antes (`OverrideEditor`) con el aspecto del
 *  mockup; misma mutación, sólo cambia el control. */
export function ColorSwatches({
  palette,
  value,
  onChange,
  inheritLabel,
  inheritTitle,
}: {
  palette: Record<ColorToken, `#${string}`>
  value: ColorToken | undefined
  onChange: (v: ColorToken | undefined) => void
  /** Sin esto, el rol siempre tiene un color propio — no hay "heredar". */
  inheritLabel?: string
  inheritTitle?: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {inheritLabel && (
        <button
          type="button"
          onClick={() => onChange(undefined)}
          {...(inheritTitle ? { title: inheritTitle } : {})}
          className={cn(
            'min-h-11 rounded-md px-2.5 py-1.5 font-mono text-[11px] lg:min-h-0',
            value == null
              ? 'border-2 border-(--color-copper) bg-(--color-copper-soft) text-(--color-copper-ink)'
              : 'border border-(--color-line) bg-(--color-surface-2) text-(--color-ink-faint) hover:text-(--color-ink)',
          )}
        >
          {inheritLabel}
        </button>
      )}
      {Object.keys(palette).map((token) => (
        <button
          key={token}
          type="button"
          title={token}
          onClick={() => onChange(token)}
          className={cn(
            'size-11 shrink-0 rounded-md lg:size-6.5',
            value === token
              ? 'border-2 border-(--color-copper) ring-2 ring-(--color-copper)/35'
              : 'border border-(--color-line)',
          )}
          style={{ background: palette[token] ?? SWATCH_FALLBACK_HEX }}
        />
      ))}
    </div>
  )
}

const CONTENT_KIND_OPTIONS = [
  { value: 'text', label: 'Texto' },
  { value: 'value', label: 'Variable' },
  { value: 'logo', label: 'Logo' },
  { value: 'blank', label: 'Vacío' },
]

/** `{ kind: 'text' | 'value' | 'logo' | 'blank' }` — el vocabulario cerrado de
 *  §3.1, nada de expresiones. Segmentado en fichas (§4.c, §11: mismo control
 *  que el resto del editor para «pocas opciones»), no un `<select>`. Con
 *  texto, además las fichas `{{token}}` del mockup (`:151-155`) para insertar
 *  un lookup o una variable de encabezado sin tipear las llaves a mano. */
export function ContentEditor({
  content,
  variables,
  lookups,
  onChange,
}: {
  content: Content
  variables: Record<string, CardVariableMeta>
  lookups?: Record<string, Lookup>
  onChange: (c: Content) => void
}) {
  const firstVar = Object.keys(variables)[0] ?? ''
  const tokenChips = [
    ...Object.keys(lookups ?? {}),
    ...['date', 'title', 'asesor'].filter((k) => k in variables),
  ]
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  function insertToken(token: string) {
    if (content.kind !== 'text') {
      return
    }
    const el = textareaRef.current
    const text = content.text
    const start = el?.selectionStart ?? text.length
    const end = el?.selectionEnd ?? text.length
    onChange({
      kind: 'text',
      text: `${text.slice(0, start)}{{${token}}}${text.slice(end)}`,
    })
  }

  return (
    <div className="space-y-1.5">
      <SegmentedControl
        ariaLabel="Contenido"
        size="sm"
        options={CONTENT_KIND_OPTIONS}
        value={content.kind}
        onChange={(kind) => {
          if (kind === 'text') {
            onChange({ kind: 'text', text: '' })
          } else if (kind === 'value') {
            onChange({
              kind: 'value',
              variable: firstVar,
              format: 'usd-suffix',
            })
          } else if (kind === 'logo') {
            onChange({ kind: 'logo' })
          } else {
            onChange({ kind: 'blank' })
          }
        }}
      />
      {content.kind === 'text' && (
        <>
          <textarea
            ref={textareaRef}
            className="input w-full"
            rows={2}
            value={content.text}
            placeholder="Texto — admite {{variable}} y {{variable|formato}}"
            onChange={(e) => onChange({ kind: 'text', text: e.target.value })}
          />
          {tokenChips.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {tokenChips.map((token) => (
                <button
                  key={token}
                  type="button"
                  title={variables[token]?.label ?? token}
                  onClick={() => insertToken(token)}
                  className="min-h-11 rounded border border-(--color-line) bg-(--color-surface) px-1.5 py-0.5 font-mono text-[10.5px] text-(--color-copper-ink) hover:border-(--color-copper) hover:bg-(--color-surface-2) lg:min-h-0"
                >
                  {`{{${token}}}`}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {content.kind === 'value' && (
        <div className="flex flex-wrap items-center gap-2">
          <VariableSelect
            variables={variables}
            value={content.variable}
            onChange={(v) =>
              onChange({ kind: 'value', variable: v, format: content.format })
            }
          />
          <FormatSelect
            value={content.format}
            onChange={(f) =>
              onChange({ kind: 'value', variable: content.variable, format: f })
            }
          />
        </div>
      )}
    </div>
  )
}

export function HideRulesEditor({
  rules,
  variables,
  onChange,
}: {
  rules: HideRule[]
  variables: Record<string, CardVariableMeta>
  onChange: (rules: HideRule[]) => void
}) {
  const firstVar = Object.keys(variables)[0] ?? ''
  return (
    <div className="space-y-1.5">
      {rules.map((rule, i) => (
        <div
          key={i}
          className="space-y-1.5 rounded-md border border-(--color-line) bg-(--color-surface-2) p-2"
        >
          <div className="flex items-center gap-1.5">
            <select
              className="select h-11 flex-1 lg:h-auto"
              value={rule.kind}
              onChange={(e) => {
                const kind = e.target.value as HideRule['kind']
                const next = [...rules]
                next[i] = { kind, variable: rule.variable }
                onChange(next)
              }}
            >
              {(Object.keys(HIDE_RULE_LABEL) as HideRule['kind'][]).map((k) => (
                <option key={k} value={k}>
                  {HIDE_RULE_LABEL[k]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-ghost btn-sm size-11 text-(--color-rust-ink) lg:size-8"
              onClick={() => onChange(rules.filter((_, ri) => ri !== i))}
            >
              <Trash2 size={13} />
            </button>
          </div>
          <VariableSelect
            variables={variables}
            value={rule.variable}
            onChange={(v) => {
              const next = [...rules]
              next[i] = { ...rule, variable: v }
              onChange(next)
            }}
          />
        </div>
      ))}
      <button
        type="button"
        className="btn btn-ghost btn-sm h-11 lg:h-auto"
        onClick={() =>
          onChange([...rules, { kind: 'zero', variable: firstVar }])
        }
      >
        <Plus size={13} /> + Condición
      </button>
    </div>
  )
}
