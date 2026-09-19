'use client'

import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { ColorPicker } from '@/components/ui/color-picker'
import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import { diagnoseCardDefinition } from '@/features/cotizaciones/lib/card-templates/editor-diagnostics'
import {
  addColumnWithLabel,
  addGroupWithLabel,
  addPaletteColor,
  removePaletteColor,
  setGridColor,
  setPaletteColor,
} from '@/features/cotizaciones/lib/card-templates/edit-ops'
import {
  DEFAULT_NEW_PALETTE_COLOR,
  SWATCH_FALLBACK_HEX,
  normalizeHexColor,
} from '@/features/cotizaciones/lib/card-templates/palette-defaults'
import {
  slugify,
  uniqueSlug,
} from '@/features/cotizaciones/lib/card-templates/ids'
import type { NodeAddress } from '@/features/cotizaciones/lib/card-templates/address'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { Row, Section } from './content-section'
import { NodeActions } from './node-actions'
import { VersionsSection } from './versions-section'

function Swatch({ hex }: { hex: string }) {
  return (
    <span
      className="inline-block size-3.5 rounded-sm border border-(--color-line) align-text-bottom"
      style={{ background: hex }}
    />
  )
}

/** La caja de Resumen › Validación (§9.b, mockup `:292`, `:924-926`): verde
 *  sin errores ni avisos, ámbar si hay algo que mirar (avisos o errores de
 *  `validateCardDefinition` + diagnósticos propios del editor, §1). El
 *  detalle de cada uno sigue debajo, como antes — esto es sólo el resumen. */
function ValidationSummaryBox({
  errorCount,
  warningCount,
}: {
  errorCount: number
  warningCount: number
}) {
  const total = errorCount + warningCount
  if (total === 0) {
    return (
      <div className="rounded-md border border-(--color-pine-ink)/40 bg-(--color-pine-soft) p-2.5 text-xs leading-relaxed text-(--color-pine-ink)">
        Sin errores. La tarjeta se puede publicar.
      </div>
    )
  }
  return (
    <div className="rounded-md border border-(--color-amber-ink)/40 bg-amber-50 p-2.5 text-xs leading-relaxed text-(--color-amber-ink) dark:bg-amber-500/15">
      {total} {total === 1 ? 'aviso' : 'avisos'}
      {errorCount > 0 &&
        ` (${errorCount} ${errorCount === 1 ? 'bloquea' : 'bloquean'} publicar)`}
    </div>
  )
}

function AddColumnForm({
  definition,
  onDone,
  edit,
}: {
  definition: QuoteCardDefinition
  onDone: () => void
  edit: EditCardDefinition
}) {
  const [label, setLabel] = useState('')
  const [width, setWidth] = useState(80)
  const [afterColumnId, setAfterColumnId] = useState('__end__')
  const [sourceColumnId, setSourceColumnId] = useState(
    definition.columns[definition.columns.length - 1]?.id ?? '',
  )
  const source = definition.columns.find((c) => c.id === sourceColumnId)
  const wouldBeInvalid = !source || source.width - width <= 0

  function add() {
    const trimmed = label.trim()
    if (!trimmed || wouldBeInvalid) {
      return
    }
    edit(
      (d) =>
        addColumnWithLabel(d, trimmed, {
          afterColumnId: afterColumnId === '__end__' ? null : afterColumnId,
          widthSourceColumnId: sourceColumnId,
          width,
        }),
      {
        label: `+ columna «${trimmed}»`,
        selection: { kind: 'column', columnId: slugify(trimmed) },
      },
    )
    onDone()
  }

  return (
    <div className="space-y-1.5 rounded-md border border-(--color-line) p-2.5">
      <input
        className="input h-11 w-full lg:h-auto"
        autoFocus
        placeholder="Etiqueta (ej: Garantía)"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="number"
          className="input h-11 w-20 lg:h-auto"
          min={1}
          value={width}
          onChange={(e) => setWidth(Number(e.target.value))}
        />
        <span className="text-xs text-(--color-ink-faint)">px, restado de</span>
        <select
          className="select h-11 lg:h-auto"
          value={sourceColumnId}
          onChange={(e) => setSourceColumnId(e.target.value)}
        >
          {definition.columns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} ({c.width}px)
            </option>
          ))}
        </select>
        <select
          className="select h-11 lg:h-auto"
          value={afterColumnId}
          onChange={(e) => setAfterColumnId(e.target.value)}
        >
          <option value="__end__">al final</option>
          {definition.columns.map((c) => (
            <option key={c.id} value={c.id}>
              después de {c.label}
            </option>
          ))}
        </select>
      </div>
      {wouldBeInvalid && source && (
        <p className="text-xs text-(--color-rust-ink)">
          «{source.label}» sólo tiene {source.width}px.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm h-11 lg:h-auto"
          onClick={onDone}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm h-11 lg:h-auto"
          onClick={add}
          disabled={!label.trim() || wouldBeInvalid}
        >
          <Plus size={13} /> Agregar
        </button>
      </div>
    </div>
  )
}

/**
 * El resumen (§4.c, fila `card`): columnas, paleta, roles, validación y
 * versiones — todo lo que hoy vive repartido entre los ocho paneles y las
 * dos listas de arriba (`card-template-editor.tsx:34-64`). Sin `edit`
 * (viendo una versión que no es el borrador, §10 caso 6): sólo lectura.
 */
export function OverviewInspector({
  definition,
  allowedVariables,
  onSelect,
  edit,
  history,
  historySelectedId,
  isEditingSelected,
  busy,
  onSelectVersion,
  onLoadIntoDraft,
  onDiscardDraft,
}: {
  definition: QuoteCardDefinition
  allowedVariables: readonly string[]
  onSelect: (address: NodeAddress) => void
  edit?: EditCardDefinition
  history: CardTemplateVersionHistoryRow[]
  historySelectedId: string | null
  isEditingSelected: boolean
  busy: boolean
  onSelectVersion: (row: CardTemplateVersionHistoryRow) => void
  onLoadIntoDraft: (row: CardTemplateVersionHistoryRow) => void
  onDiscardDraft: (row: CardTemplateVersionHistoryRow) => void
}) {
  const [addingColumn, setAddingColumn] = useState(false)
  const [newColorLabel, setNewColorLabel] = useState('')
  const widthSum = definition.columns.reduce((s, c) => s + c.width, 0)
  const validation = validateCardDefinition(
    definition,
    allowedVariables,
    definition.source,
  )
  const diagnostics = diagnoseCardDefinition(definition, allowedVariables)

  return (
    <div className="space-y-3">
      <Section title="Columnas">
        <ul className="space-y-1">
          {definition.columns.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSelect({ kind: 'column', columnId: c.id })}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2) lg:min-h-0"
              >
                <span>{c.label || c.id}</span>
                <span className="font-mono text-(--color-ink-faint)">
                  {c.width}px
                </span>
              </button>
            </li>
          ))}
        </ul>
        <Row
          label="Σ ancho"
          value={`${widthSum} / ${definition.width}px`}
          mono
        />
        {edit &&
          (addingColumn ? (
            <AddColumnForm
              definition={definition}
              edit={edit}
              onDone={() => setAddingColumn(false)}
            />
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm h-11 lg:h-auto"
              onClick={() => setAddingColumn(true)}
            >
              <Plus size={13} /> Agregar columna
            </button>
          ))}
      </Section>

      <Section title="Paleta">
        <div className="grid grid-cols-1 gap-1.5">
          {Object.entries(definition.palette).map(([token, hex]) =>
            edit ? (
              <div
                key={token}
                className="flex items-center gap-2 rounded-md border border-(--color-line) p-1.5"
              >
                <ColorPicker
                  value={hex}
                  onChange={(c) =>
                    edit(
                      (d) => setPaletteColor(d, token, normalizeHexColor(c)),
                      {
                        label: `color «${token}»`,
                        coalesceKey: `palette:${token}`,
                      },
                    )
                  }
                  size="sm"
                  colors={[]}
                />
                <span className="flex-1 truncate font-mono text-xs">
                  {token}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm h-11 text-(--color-rust-ink) lg:h-auto"
                  onClick={() =>
                    edit((d) => removePaletteColor(d, token), {
                      label: `quitar color «${token}»`,
                    })
                  }
                  title={`Quitar ${token}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ) : (
              <div key={token} className="flex items-center gap-1.5 text-xs">
                <Swatch hex={hex} />
                <span className="truncate font-mono">{token}</span>
              </div>
            ),
          )}
        </div>
        {edit && (
          <div className="flex items-center gap-2">
            <input
              className="input h-11 flex-1 lg:h-auto"
              placeholder="Nombre del color nuevo"
              value={newColorLabel}
              onChange={(e) => setNewColorLabel(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm h-11 lg:h-auto"
              onClick={() => {
                const trimmed = newColorLabel.trim()
                if (!trimmed) {
                  return
                }
                edit(
                  (d) => addPaletteColor(d, trimmed, DEFAULT_NEW_PALETTE_COLOR),
                  { label: `+ color «${trimmed}»` },
                )
                setNewColorLabel('')
              }}
              disabled={!newColorLabel.trim()}
            >
              <Plus size={13} /> Agregar
            </button>
          </div>
        )}
        {edit ? (
          <div className="flex items-center gap-2 border-t border-(--color-line) pt-2">
            <span className="text-xs text-(--color-ink-soft)">
              Color de las líneas
            </span>
            <select
              className="select h-11 lg:h-auto"
              value={definition.grid}
              onChange={(e) =>
                edit((d) => setGridColor(d, e.target.value), {
                  label: 'color de las líneas',
                })
              }
            >
              {Object.keys(definition.palette).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <Row label="Color de las líneas" value={definition.grid} mono />
        )}
      </Section>

      <Section title="Roles">
        <ul className="space-y-1">
          {Object.entries(definition.styles).map(([id, style]) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => onSelect({ kind: 'role', styleId: id })}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2) lg:min-h-0"
              >
                <span className="flex items-center gap-1.5">
                  <Swatch
                    hex={definition.palette[style.bg] ?? SWATCH_FALLBACK_HEX}
                  />
                  <span className="font-mono">{id}</span>
                </span>
                <span className="text-(--color-ink-faint)">
                  {style.fontSize}px · {style.fontWeight}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Validación">
        <ValidationSummaryBox
          errorCount={
            validation.errors.length +
            diagnostics.filter((d) => d.severity === 'error').length
          }
          warningCount={
            validation.warnings.length +
            diagnostics.filter((d) => d.severity === 'warning').length
          }
        />
        {validation.errors.map((e, i) => (
          <p key={`e${i}`} className="text-xs text-(--color-rust-ink)">
            {e}
          </p>
        ))}
        {validation.warnings.map((w, i) => (
          <p key={`w${i}`} className="text-xs text-(--color-amber-ink)">
            {w}
          </p>
        ))}
        {diagnostics.map((d) => (
          <button
            key={d.id}
            type="button"
            disabled={!d.address}
            onClick={() => d.address && onSelect(d.address)}
            className={
              d.severity === 'error'
                ? 'block w-full text-left text-xs text-(--color-rust-ink) hover:underline disabled:no-underline'
                : 'block w-full text-left text-xs text-(--color-amber-ink) hover:underline disabled:no-underline'
            }
          >
            {d.message}
          </button>
        ))}
      </Section>

      {edit && (
        <NodeActions
          actions={[
            {
              label: '+ Grupo',
              onClick: () => {
                const label = `Grupo ${definition.groups.length + 1}`
                const id = uniqueSlug(
                  label,
                  new Set(definition.groups.map((g) => g.id)),
                )
                edit((d) => addGroupWithLabel(d, label), {
                  label: '+ grupo',
                  selection: { kind: 'group', groupId: id },
                })
              },
            },
            { label: '+ Columna', onClick: () => setAddingColumn(true) },
          ]}
        />
      )}

      <Section title="Versiones">
        <VersionsSection
          rows={history}
          selectedId={historySelectedId}
          isEditingSelected={isEditingSelected}
          busy={busy}
          onSelect={onSelectVersion}
          onLoadIntoDraft={onLoadIntoDraft}
          onDiscardDraft={onDiscardDraft}
        />
      </Section>
    </div>
  )
}
