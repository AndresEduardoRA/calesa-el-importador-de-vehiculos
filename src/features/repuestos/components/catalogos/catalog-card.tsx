'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { splitEntries, swapNeighborId } from '../../lib/catalog-entries'
import type { PartsCatalogDef } from '../../lib/parts-catalogs'
import type { PartsCatalogData, PartsCatalogEntry } from '../../types'
import { CatalogEntryForm } from './catalog-entry-form'
import { CatalogEntryRow } from './catalog-entry-row'

/**
 * Un catálogo: título, para qué sirve, sus valores activos en orden y, aparte,
 * los desactivados. Solo presentación: el estado de las mutaciones (ocupado,
 * error, confirmaciones) es de `CatalogosScreen`; acá vive solo si el alta o
 * una edición están abiertas.
 *
 * Los desactivados se muestran —a quien solo lee también— porque son los que
 * explican por qué un valor ya no aparece en un selector.
 */
export function CatalogCard({
  def,
  data,
  canWrite,
  busy,
  error,
  onCreate,
  onUpdate,
  onSetActive,
  onMove,
  onDelete,
}: {
  def: PartsCatalogDef
  data: PartsCatalogData
  canWrite: boolean
  busy: boolean
  error: string | null
  onCreate: (name: string, description: string) => Promise<boolean>
  onUpdate: (
    entry: PartsCatalogEntry,
    name: string,
    description: string,
  ) => Promise<boolean>
  onSetActive: (entry: PartsCatalogEntry, isActive: boolean) => void
  onMove: (entry: PartsCatalogEntry, neighborId: string) => void
  onDelete: (entry: PartsCatalogEntry) => void
}) {
  const [adding, setAdding] = useState(false)
  const { active, inactive } = splitEntries(data.entries)

  function row(entry: PartsCatalogEntry) {
    const isActive = entry.isActive
    const up = isActive ? swapNeighborId(active, entry.id, 'up') : null
    const down = isActive ? swapNeighborId(active, entry.id, 'down') : null
    return (
      <CatalogEntryRow
        key={entry.id}
        entry={entry}
        canWrite={canWrite}
        busy={busy}
        referenceCount={data.referenceCounts[entry.id] ?? 0}
        canMoveUp={up != null}
        canMoveDown={down != null}
        onUpdate={(name, description) => onUpdate(entry, name, description)}
        onSetActive={(next) => onSetActive(entry, next)}
        onMove={(direction) => {
          const neighbor = direction === 'up' ? up : down
          if (neighbor) {
            onMove(entry, neighbor)
          }
        }}
        onDelete={() => onDelete(entry)}
      />
    )
  }

  return (
    <section
      aria-labelledby={`catalog-${def.key}`}
      className="card space-y-3 p-4 sm:p-5"
    >
      <header>
        <h2
          id={`catalog-${def.key}`}
          className="m-0 text-[15px] font-semibold text-(--color-ink)"
        >
          {def.title}
        </h2>
        <p className="m-0 mt-0.5 text-[12px] leading-relaxed text-(--color-ink-faint)">
          {def.description}
        </p>
      </header>

      {error && (
        <p role="alert" className="m-0 text-[12.5px] text-(--color-rust-ink)">
          {error}
        </p>
      )}

      {data.entries.length === 0 && (
        <p className="m-0 text-[12px] text-(--color-ink-faint)">
          {canWrite
            ? 'Todavía no hay ningún valor cargado. Agregá el primero abajo.'
            : 'Todavía no hay ningún valor cargado. Los carga quien administra los catálogos.'}
        </p>
      )}

      {active.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {active.map(row)}
        </ul>
      )}

      {inactive.length > 0 && (
        <div className="space-y-1.5 border-t border-(--color-line) pt-2.5">
          <h3 className="m-0 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
            Desactivados
          </h3>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {inactive.map(row)}
          </ul>
        </div>
      )}

      {canWrite && (
        <div className="rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-2.5">
          {adding ? (
            <CatalogEntryForm
              submitLabel="Crear"
              busy={busy}
              onSubmit={async (name, description) => {
                const ok = await onCreate(name, description)
                if (ok) {
                  setAdding(false)
                }
                return ok
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="text-[11.5px] font-medium text-(--color-copper-ink)"
            >
              <Plus size={13} className="mr-1 inline" /> Agregar {def.singular}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
