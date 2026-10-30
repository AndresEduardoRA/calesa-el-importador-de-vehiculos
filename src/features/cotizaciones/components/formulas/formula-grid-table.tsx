'use client'

import { cn, fmtNum } from '@/lib/utils'
import {
  fromCellInputValue,
  toCellInputValue,
} from '@/features/cotizaciones/lib/formula-cell-format'
import type {
  FormulaBand,
  FormulaRow,
  SampleUnitField,
} from '@/features/configuracion/lib/quote-formula-rows'
import type { QuoteSettingKey } from '@/features/configuracion/lib/quote-settings'

const GRID_COLS =
  'grid-cols-[26px_minmax(0,1fr)_60px_112px_minmax(0,1fr)] items-stretch'

// Ámbar accesible: `--color-amber` (#f79009) no tiene `-soft`/`-ink` propios
// (ver el comentario de `lead-list-card.tsx`), así que para fondo se mezcla
// contra la superficie de la tarjeta y para texto se reutiliza
// `--viz-status-warn` — el mismo patrón que ya usan `audit-row.tsx` /
// `audit-detail-drawer.tsx`, no un token nuevo.
const EDIT_BG =
  'color-mix(in oklab, var(--color-amber) 10%, var(--color-card-bg))'
const TRACE_CLASS =
  'outline outline-2 outline-dashed outline-(--color-amber) outline-offset-[-2px]'

function fmtCellValue(n: number, format: 'usd' | 'pct' | 'raw'): string {
  if (format === 'raw') {
    return n.toFixed(2)
  }
  return fmtNum(n)
}

function Gutter({ n }: { n: number }) {
  return (
    <div className="flex items-center justify-center border-r border-(--color-line) bg-(--color-surface-3) font-mono text-[10px] text-(--color-ink-faint)">
      {n}
    </div>
  )
}

function BandRow({ band, n }: { band: FormulaBand; n: number }) {
  return (
    <div className={cn('grid border-b border-(--color-line)', GRID_COLS)}>
      <Gutter n={n} />
      <div className="col-span-4 flex items-center gap-2 bg-(--color-surface-3) px-2.5 py-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-(--color-ink-soft)">
          {band.title}
        </span>
        <span className="text-[11px] text-(--color-ink-faint)">
          {band.note}
        </span>
      </div>
    </div>
  )
}

function DataRow({
  row,
  n,
  selected,
  traced,
  value,
  paramValues,
  disabled,
  readOnly,
  onSelect,
  onParamChange,
  onSampleChange,
}: {
  row: FormulaRow
  n: number
  selected: boolean
  traced: boolean
  /** Valor a MOSTRAR en la celda de valor: el crudo si es editable, el
   * calculado si no — resuelto por `formula-grid.tsx` vía `resolveValue`. */
  value: number | null
  /** Params crudos (`values` del borrador), para el input de % de una fila
   * `param` con `computed`: ahí la celda de valor muestra el CALCULADO
   * (`value`), pero el input de % tiene que seguir editando el crudo — dos
   * números distintos que `resolveValue` no puede devolver a la vez. */
  paramValues: Record<string, number>
  disabled: boolean | undefined
  /** Mirando una versión que no es el borrador: las celdas `sample`/`param`
   * se muestran como texto plano en vez de `<input>` — nada de gris
   * deshabilitado, que invita a probar. Distinto de `disabled` (bloqueo
   * temporal por un guardado en curso). */
  readOnly: boolean | undefined
  onSelect: (id: string) => void
  onParamChange: (key: QuoteSettingKey, value: number) => void
  onSampleChange: (field: SampleUnitField, value: number) => void
}) {
  const conceptCellClass = cn(
    'flex min-w-0 items-center border-r border-(--color-line)/60 px-2.5',
    traced && TRACE_CLASS,
  )
  const valueCellClass = cn(
    'flex items-center border-r border-(--color-line)/60 px-2 text-right',
    traced && TRACE_CLASS,
  )

  let pctCell: React.ReactNode = null
  let valueCell: React.ReactNode

  switch (row.kind) {
    case 'rate': {
      valueCell = (
        <span className="w-full font-mono text-[12.5px] text-(--color-ink-faint)">
          {value != null ? value.toFixed(2) : '—'}
        </span>
      )
      break
    }
    case 'sample': {
      if (row.options) {
        const current = value ?? row.defaultValue
        valueCell = readOnly ? (
          <span
            role="button"
            tabIndex={0}
            onClick={() => onSelect(row.id)}
            aria-label={row.label}
            className="w-full cursor-pointer text-[12.5px] text-(--color-ink-soft)"
          >
            {row.options.find((o) => o.value === current)?.label ?? current}
          </span>
        ) : (
          <select
            disabled={disabled}
            value={current}
            onFocus={() => onSelect(row.id)}
            onChange={(e) =>
              onSampleChange(row.sampleField, Number(e.target.value))
            }
            aria-label={row.label}
            className="input w-full border-0 bg-transparent px-0 text-right text-[12.5px] disabled:opacity-50"
          >
            {row.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )
        break
      }
      valueCell = readOnly ? (
        <span
          role="button"
          tabIndex={0}
          onClick={() => onSelect(row.id)}
          aria-label={row.label}
          className="w-full cursor-pointer font-mono text-[12.5px] text-(--color-ink-soft)"
        >
          {fmtCellValue(value ?? row.defaultValue, 'usd')}
        </span>
      ) : (
        <input
          type="number"
          step={1}
          disabled={disabled}
          value={toCellInputValue(value ?? row.defaultValue, 'usd')}
          onFocus={() => onSelect(row.id)}
          onChange={(e) => {
            const v = fromCellInputValue(e.target.value, 'usd')
            if (v != null) {
              onSampleChange(row.sampleField, v)
            }
          }}
          aria-label={row.label}
          className="input tabular w-full border-0 bg-transparent px-0 text-right disabled:opacity-50"
        />
      )
      break
    }
    case 'param': {
      if (row.computed) {
        pctCell = readOnly ? (
          <span
            role="button"
            tabIndex={0}
            onClick={() => onSelect(row.id)}
            aria-label={`Porcentaje — ${row.label}`}
            className="w-full cursor-pointer text-center font-mono text-xs text-(--color-ink-soft)"
          >
            {fmtCellValue(paramValues[row.settingKey] ?? 0, row.format)}
          </span>
        ) : (
          <input
            type="number"
            step={0.01}
            disabled={disabled}
            value={toCellInputValue(
              paramValues[row.settingKey] ?? 0,
              row.format,
            )}
            onFocus={() => onSelect(row.id)}
            onChange={(e) => {
              const v = fromCellInputValue(e.target.value, row.format)
              if (v != null) {
                onParamChange(row.settingKey, v)
              }
            }}
            aria-label={`Porcentaje — ${row.label}`}
            className="input tabular w-full border-0 bg-transparent px-0 text-center text-xs disabled:opacity-50"
          />
        )
        valueCell = (
          <span
            role="button"
            tabIndex={0}
            onClick={() => onSelect(row.id)}
            className="w-full cursor-pointer font-mono text-[12.5px] text-(--color-ink-soft)"
          >
            {value != null ? fmtNum(value) : '—'}
          </span>
        )
      } else {
        valueCell = readOnly ? (
          <span
            role="button"
            tabIndex={0}
            onClick={() => onSelect(row.id)}
            aria-label={row.label}
            className="w-full cursor-pointer font-mono text-[12.5px] text-(--color-ink-soft)"
          >
            {fmtCellValue(value ?? 0, row.format)}
          </span>
        ) : (
          <input
            type="number"
            step={row.format === 'raw' ? 0.01 : 1}
            disabled={disabled}
            value={toCellInputValue(value ?? 0, row.format)}
            onFocus={() => onSelect(row.id)}
            onChange={(e) => {
              const v = fromCellInputValue(e.target.value, row.format)
              if (v != null) {
                onParamChange(row.settingKey, v)
              }
            }}
            aria-label={row.label}
            className="input tabular w-full border-0 bg-transparent px-0 text-right disabled:opacity-50"
          />
        )
      }
      break
    }
    case 'computed': {
      valueCell = (
        <span
          role="button"
          tabIndex={0}
          onClick={() => onSelect(row.id)}
          className={cn(
            'w-full cursor-pointer font-mono text-[12.5px]',
            row.subtotal
              ? 'font-semibold text-(--color-pine-ink)'
              : 'text-(--color-ink-soft)',
          )}
        >
          {value != null ? fmtCellValue(value, 'usd') : '—'}
        </span>
      )
      break
    }
  }

  const isEditableCell =
    !readOnly &&
    (row.kind === 'sample' || (row.kind === 'param' && !row.computed))
  const isSubtotal = row.kind === 'computed' && row.subtotal

  return (
    <div
      className={cn(
        'grid border-b border-(--color-line)/60',
        GRID_COLS,
        selected && 'bg-(--color-copper-soft)',
      )}
    >
      <Gutter n={n} />
      <div className={conceptCellClass}>
        <span className="truncate text-[12.5px] font-medium">{row.label}</span>
      </div>
      <div className="flex items-center justify-center border-r border-(--color-line)/60 px-1">
        {pctCell}
      </div>
      <div
        className={valueCellClass}
        style={
          isEditableCell
            ? { background: EDIT_BG }
            : isSubtotal
              ? undefined
              : row.kind === 'computed' || row.kind === 'param'
                ? { background: 'var(--color-surface-3)' }
                : undefined
        }
      >
        {valueCell}
      </div>
      <div className="flex min-w-0 items-center px-2.5 text-[11.5px] text-(--color-ink-faint)">
        <span className="truncate">{row.note}</span>
      </div>
    </div>
  )
}

// Numeración del gutter: un solo contador para bandas + filas, como en el
// prototipo (`filas`/`banda` comparten `n`). Se calcula ANTES del render en
// una función pura aparte — mutar `n` dentro del `.map()` que arma el JSX es
// justo lo que el linter de React Compiler prohíbe (`n` sería una variable
// reasignada después de terminado el render).
type GridLine =
  | { kind: 'band'; key: string; n: number; band: FormulaBand }
  | { kind: 'row'; key: string; n: number; row: FormulaRow }

function buildGridLines(bands: readonly FormulaBand[]): GridLine[] {
  const lines: GridLine[] = []
  let n = 0
  for (const [bi, band] of bands.entries()) {
    n += 1
    lines.push({ kind: 'band', key: `band-${bi}`, n, band })
    for (const row of band.rows) {
      n += 1
      lines.push({ kind: 'row', key: row.id, n, row })
    }
  }
  return lines
}

/**
 * La grilla estilo planilla: bandas + filas, con la celda seleccionada y el
 * trazado de precedentes en borde punteado ámbar. Traducción del prototipo de
 * la planilla Excel de cotización a componentes
 * reales — colores del sistema de tokens del proyecto, no los hex del
 * prototipo.
 */
export function FormulaGridTable({
  bands,
  resolveValue,
  values,
  selectedId,
  precedentIds,
  onSelect,
  onParamChange,
  onSampleChange,
  disabled,
  readOnly,
}: {
  bands: readonly FormulaBand[]
  resolveValue: (row: FormulaRow) => number | null
  /** Params crudos del borrador — ver el docblock de `paramValues` en `DataRow`. */
  values: Record<string, number>
  selectedId: string
  precedentIds: ReadonlySet<string>
  onSelect: (id: string) => void
  onParamChange: (key: QuoteSettingKey, value: number) => void
  onSampleChange: (field: SampleUnitField, value: number) => void
  disabled?: boolean
  readOnly?: boolean
}) {
  const lines = buildGridLines(bands)
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border border-(--color-line)">
        <div className="min-w-[560px]">
          <div className={cn('grid border-b border-(--color-line)', GRID_COLS)}>
            <div className="border-r border-(--color-line) bg-(--color-surface-3)" />
            {['A · concepto', 'B · %', 'C · valor', 'D · de dónde sale'].map(
              (label) => (
                <div
                  key={label}
                  className="border-r border-(--color-line) bg-(--color-surface-3) px-2.5 py-1 font-mono text-[10.5px] font-semibold text-(--color-ink-faint)"
                >
                  {label}
                </div>
              ),
            )}
          </div>
          {lines.map((line) =>
            line.kind === 'band' ? (
              <BandRow key={line.key} band={line.band} n={line.n} />
            ) : (
              <DataRow
                key={line.key}
                row={line.row}
                n={line.n}
                selected={line.row.id === selectedId}
                traced={precedentIds.has(line.row.id)}
                value={resolveValue(line.row)}
                paramValues={values}
                disabled={disabled}
                readOnly={readOnly}
                onSelect={onSelect}
                onParamChange={onParamChange}
                onSampleChange={onSampleChange}
              />
            ),
          )}
        </div>
      </div>
      <CellLegend />
    </div>
  )
}

function CellLegend() {
  const items: { swatch: React.CSSProperties; label: string }[] = [
    {
      swatch: { background: EDIT_BG, border: '1px solid var(--color-amber)' },
      label: 'Se edita',
    },
    {
      swatch: {
        background: 'var(--color-surface-3)',
        border: '1px solid var(--color-line-strong)',
      },
      label: 'Se calcula',
    },
    {
      swatch: {
        background: 'var(--color-pine-soft)',
        border: '1px solid var(--color-pine-ink)',
      },
      label: 'Subtotal',
    },
    {
      swatch: {
        background: 'transparent',
        border: '1px dashed var(--color-amber)',
      },
      label: 'De acá sale la celda elegida',
    },
  ]
  return (
    <div className="flex flex-wrap items-center gap-4 px-1 text-[11.5px] text-(--color-ink-faint)">
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-1.5">
          <span
            className="h-3 w-3.5 rounded-sm"
            style={item.swatch}
            aria-hidden
          />
          {item.label}
        </div>
      ))}
    </div>
  )
}
