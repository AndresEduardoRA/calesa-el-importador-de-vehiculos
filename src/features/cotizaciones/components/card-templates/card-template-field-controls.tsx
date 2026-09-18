'use client'

import { Plus, Trash2 } from 'lucide-react'
import { setOptional } from '@/features/cotizaciones/lib/card-templates/set-optional'
import type {
  Cell,
  ColorToken,
  ColumnId,
  Content,
  HideRule,
  QuoteCardColumn,
  QuoteCardDefinition,
  StyleId,
  StyleOverride,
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

/** Siempre 6 dígitos: el `<input type=color>` de `ColorPicker` ya los da así,
 *  pero se normaliza igual por si un valor llega de otro lado (3 dígitos,
 *  mayúsculas) — el validador SQL exige exactamente `^#[0-9A-Fa-f]{6}$`
 *  (docs/plantillas-cotizacion.md, enunciado). */
export function normalizeHexColor(hex: string): `#${string}` {
  const h = hex.trim().toLowerCase()
  if (/^#[0-9a-f]{3}$/.test(h)) {
    return `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` as `#${string}`
  }
  if (/^#[0-9a-f]{6}$/.test(h)) {
    return h as `#${string}`
  }
  return '#000000'
}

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
      className="select"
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
      className="select"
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
      className="select"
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
      <label className="flex items-center gap-1.5 text-xs text-(--color-ink-soft)">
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
        style={{ background: palette[value] ?? '#ffffff' }}
      />
      <select
        className="select"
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
          background: styles[value] ? palette[styles[value].bg] : '#fff',
        }}
      />
      <select
        className="select"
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

/** Lo único que una celda suelta puede pisar del rol: color de fondo y de
 *  texto, opt-in cada uno. */
export function OverrideEditor({
  palette,
  value,
  onChange,
}: {
  palette: Record<ColorToken, `#${string}`>
  value: StyleOverride | undefined
  onChange: (v: StyleOverride | undefined) => void
}) {
  const firstToken = Object.keys(palette)[0] ?? 'white'

  // `exactOptionalPropertyTypes` no acepta `{ bg: undefined }` para un
  // `bg?: ColorToken` — para "quitar" la clave hay que destructurarla afuera,
  // no asignarle `undefined` (CLAUDE.md).
  function setBg(next: string | undefined) {
    if (next == null) {
      const { bg: _bg, ...rest } = value ?? {}
      onChange(Object.keys(rest).length > 0 ? rest : undefined)
      return
    }
    onChange({ ...value, bg: next })
  }
  function setFg(next: string | undefined) {
    if (next == null) {
      const { fg: _fg, ...rest } = value ?? {}
      onChange(Object.keys(rest).length > 0 ? rest : undefined)
      return
    }
    onChange({ ...value, fg: next })
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          checked={value?.bg != null}
          onChange={(e) =>
            setBg(e.target.checked ? (value?.bg ?? firstToken) : undefined)
          }
        />
        Fondo propio
      </label>
      {value?.bg != null && (
        <ColorTokenSelect palette={palette} value={value.bg} onChange={setBg} />
      )}
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          checked={value?.fg != null}
          onChange={(e) =>
            setFg(e.target.checked ? (value?.fg ?? firstToken) : undefined)
          }
        />
        Texto propio
      </label>
      {value?.fg != null && (
        <ColorTokenSelect palette={palette} value={value.fg} onChange={setFg} />
      )}
    </div>
  )
}

/** `{ kind: 'text' | 'value' | 'logo' | 'blank' }` — el vocabulario cerrado de
 *  §3.1, nada de expresiones. */
export function ContentEditor({
  content,
  variables,
  onChange,
}: {
  content: Content
  variables: Record<string, CardVariableMeta>
  onChange: (c: Content) => void
}) {
  const firstVar = Object.keys(variables)[0] ?? ''
  return (
    <div className="space-y-1.5">
      <select
        className="select"
        value={content.kind}
        onChange={(e) => {
          const kind = e.target.value as Content['kind']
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
      >
        <option value="text">Texto</option>
        <option value="value">Valor de una variable</option>
        <option value="logo">Logo</option>
        <option value="blank">Vacío</option>
      </select>
      {content.kind === 'text' && (
        <textarea
          className="input w-full"
          rows={1}
          value={content.text}
          placeholder="Texto — admite {{variable}} y {{variable|formato}}"
          onChange={(e) => onChange({ kind: 'text', text: e.target.value })}
        />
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
        <div key={i} className="flex flex-wrap items-center gap-2">
          <select
            className="select"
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
          <VariableSelect
            variables={variables}
            value={rule.variable}
            onChange={(v) => {
              const next = [...rules]
              next[i] = { ...rule, variable: v }
              onChange(next)
            }}
          />
          <button
            type="button"
            className="btn btn-ghost btn-sm text-(--color-rust)"
            onClick={() => onChange(rules.filter((_, ri) => ri !== i))}
          >
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() =>
          onChange([...rules, { kind: 'zero', variable: firstVar }])
        }
      >
        <Plus size={13} /> Agregar condición de ocultar
      </button>
    </div>
  )
}

/** Editor completo de una `Cell` (span + estilo + override + contenido) —
 *  cabecera, pie, aside de grupo/totales. */
export function CellEditor({
  cell,
  definition,
  variables,
  onChange,
  onRemove,
}: {
  cell: Cell
  definition: QuoteCardDefinition
  variables: Record<string, CardVariableMeta>
  onChange: (c: Cell) => void
  onRemove?: () => void
}) {
  return (
    <div className="space-y-2 rounded-md border border-(--color-line) p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SpanEditor
          columns={definition.columns}
          value={cell.span}
          onChange={(span) => onChange({ ...cell, span })}
        />
        {onRemove && (
          <button
            type="button"
            className="btn btn-ghost btn-sm text-(--color-rust)"
            onClick={onRemove}
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-(--color-ink-faint)">Estilo</span>
        <StyleSelect
          styles={definition.styles}
          palette={definition.palette}
          value={cell.style}
          onChange={(style) => onChange({ ...cell, style })}
        />
      </div>
      <OverrideEditor
        palette={definition.palette}
        value={cell.override}
        onChange={(override) =>
          onChange(setOptional(cell, 'override', override))
        }
      />
      <ContentEditor
        content={cell.content}
        variables={variables}
        onChange={(content) => onChange({ ...cell, content })}
      />
    </div>
  )
}
