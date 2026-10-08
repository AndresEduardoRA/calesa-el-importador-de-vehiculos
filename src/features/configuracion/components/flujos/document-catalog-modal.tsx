'use client'

import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import {
  canDeleteDocumentType,
  type DocumentTypeUsage,
} from '@/features/configuracion/lib/flow-model'
import { DOCUMENT_TYPE_PURPOSE_LABEL } from '@/features/configuracion/lib/catalog-purpose'
import {
  DocumentTypeExpiryFields,
  type DocumentTypeExpiryChoice,
} from './document-type-expiry-fields'

/**
 * Administración del catálogo de tipos de documento: alta, jubilar/reactivar,
 * ordenar y eliminar los que nunca tuvieron ninguna referencia.
 *
 * **Por qué es su propio modal y no vive dentro de «Qué pide para entrar»**:
 * administrar el catálogo es una tarea distinta de configurar una fase —
 * antes de esto, el catálogo entero sólo se veía a través del combo de una
 * fase, así que un tipo que ninguna fase pide hoy era invisible. Acá se ven
 * los N tipos completos, jubilados incluidos.
 *
 * Renombrar sigue viviendo en la tarjeta de requisito
 * (`state-requirements-section.tsx`): ya está resuelto ahí y no hace falta
 * duplicarlo.
 *
 * Paso 5 de «chapería, llegadas y vencimientos»: con `onSetExpiry`, cada tipo dice si vence
 * (`DocumentTypeExpiryFields`), y arriba se explica qué es «bloqueante» con un documento vencido
 * (decisión D6 del dueño): lo decide el requisito de cada fase, no el tipo.
 */
export function DocumentCatalogModal({
  open,
  documentTypes,
  canWrite,
  busy,
  error,
  onClose,
  onCreate,
  onSetActive,
  onMove,
  onDelete,
  purposeById = {},
  onSetPurpose,
  onSetExpiry,
  stale = false,
  onReload,
}: {
  open: boolean
  documentTypes: DocumentTypeUsage[]
  canWrite: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onCreate: (name: string, description: string) => void
  onSetActive: (doc: DocumentTypeUsage, isActive: boolean) => void
  onMove: (id: string, direction: 'up' | 'down') => void
  onDelete: (doc: DocumentTypeUsage) => void
  /**
   * «Se usa como» de cada tipo (H13, `document_types.purpose_key`): hoy sólo «Comprobante de
   * tributos», el tipo con el que «Registrar pago» archiva el comprobante. Sin `onSetPurpose` no
   * se muestra el selector.
   */
  purposeById?: Record<string, string | null>
  onSetPurpose?: (doc: DocumentTypeUsage, purpose: string | null) => void
  /** Paso 5: guardar qué vence de un tipo (`set_document_type_expiry`). Sin esto no se muestra. */
  onSetExpiry?: (
    doc: DocumentTypeUsage,
    choice: DocumentTypeExpiryChoice,
  ) => void
  /** El último error fue el conflicto PT409: ofrecer «Recargar» acá mismo. */
  stale?: boolean
  onReload?: () => void
}) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  const active = documentTypes.filter((d) => d.isActive)
  const retired = documentTypes.filter((d) => !d.isActive)

  function handleCreate() {
    if (!name.trim()) {
      return
    }
    onCreate(name, description)
    setName('')
    setDescription('')
    setAdding(false)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Catálogo de tipos de documento"
      size="md"
    >
      <div className="space-y-3">
        <p className="m-0 text-[12px] leading-relaxed text-(--color-ink-faint)">
          Los tipos que ninguna fase pide hoy también están acá — es el único
          lugar donde se ven.
        </p>

        {onSetExpiry && (
          <div className="rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-2.5 text-[12px] leading-relaxed text-(--color-ink-soft)">
            <p className="m-0 flex items-center gap-1.5 font-semibold text-(--color-ink)">
              <CalendarClock size={13} aria-hidden /> Documentos que vencen
            </p>
            <p className="m-0 mt-1">
              Marcá «Vence» en los tipos que tienen fecha de vencimiento (un
              seguro, una póliza). Un documento vencido cuenta{' '}
              <strong>como si faltara</strong>:
            </p>
            <ul className="m-0 mt-1 list-disc space-y-0.5 pl-5">
              <li>
                donde una fase lo pide como <strong>bloquea</strong>, un vencido
                no deja entrar a esa fase (alerta bloqueante);
              </li>
              <li>
                donde lo pide como <strong>solo avisa</strong>, sólo avisa
                (alerta no bloqueante).
              </li>
            </ul>
            <p className="m-0 mt-1">
              Qué bloquea se elige en «Qué pide para entrar» de cada fase, no
              acá. En los dos casos llega un aviso a la campanita al entrar en
              los días de aviso, el día que vence y el día siguiente.
            </p>
          </div>
        )}

        {error && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="m-0 min-w-0 flex-1 text-[12.5px] text-(--color-rust-ink)">
              {error}
            </p>
            {stale && onReload && (
              <button
                type="button"
                onClick={onReload}
                className="btn btn-ghost btn-sm"
              >
                <RotateCw size={13} /> Recargar
              </button>
            )}
          </div>
        )}

        {canWrite && (
          <div className="rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-2.5">
            {adding ? (
              <div className="grid gap-2">
                <Field label="Nombre *">
                  <input
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="input"
                  />
                </Field>
                <Field label="Descripción">
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="input"
                  />
                </Field>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy || !name.trim()}
                    onClick={handleCreate}
                    className="btn btn-copper btn-sm"
                  >
                    <Check size={13} /> Crear
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdding(false)
                      setName('')
                      setDescription('')
                    }}
                    className="btn btn-ghost btn-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="text-[11.5px] font-medium text-(--color-copper-ink)"
              >
                <Plus size={13} className="mr-1 inline" /> Nuevo tipo de
                documento
              </button>
            )}
          </div>
        )}

        {documentTypes.length === 0 && (
          <p className="m-0 text-[11.5px] text-(--color-ink-faint)">
            Todavía no hay ningún tipo de documento cargado.
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          {active.map((d, i) => (
            <DocumentCatalogRow
              key={d.id}
              doc={d}
              canWrite={canWrite}
              busy={busy}
              canMoveUp={i > 0}
              canMoveDown={i < active.length - 1}
              onSetActive={onSetActive}
              onMove={onMove}
              onDelete={onDelete}
              purpose={purposeById[d.id] ?? null}
              {...(onSetPurpose ? { onSetPurpose } : {})}
              {...(onSetExpiry ? { onSetExpiry } : {})}
            />
          ))}
        </div>

        {retired.length > 0 && (
          <div className="flex flex-col gap-1.5 border-t border-(--color-line) pt-2.5">
            <h4 className="m-0 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
              Jubilados
            </h4>
            {retired.map((d) => (
              <DocumentCatalogRow
                key={d.id}
                doc={d}
                canWrite={canWrite}
                busy={busy}
                canMoveUp={false}
                canMoveDown={false}
                onSetActive={onSetActive}
                onMove={onMove}
                onDelete={onDelete}
                purpose={purposeById[d.id] ?? null}
                {...(onSetPurpose ? { onSetPurpose } : {})}
                {...(onSetExpiry ? { onSetExpiry } : {})}
              />
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

function DocumentCatalogRow({
  doc,
  canWrite,
  busy,
  canMoveUp,
  canMoveDown,
  onSetActive,
  onMove,
  onDelete,
  purpose,
  onSetPurpose,
  onSetExpiry,
}: {
  doc: DocumentTypeUsage
  canWrite: boolean
  busy: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  onSetActive: (doc: DocumentTypeUsage, isActive: boolean) => void
  onMove: (id: string, direction: 'up' | 'down') => void
  onDelete: (doc: DocumentTypeUsage) => void
  purpose: string | null
  onSetPurpose?: (doc: DocumentTypeUsage, purpose: string | null) => void
  onSetExpiry?: (
    doc: DocumentTypeUsage,
    choice: DocumentTypeExpiryChoice,
  ) => void
}) {
  const canDelete = canDeleteDocumentType(doc)
  const hiddenHistoricalCount = doc.documentReferenceCount - doc.documentCount

  return (
    <div
      className={cn(
        'rounded-xl border border-(--color-line) px-2.5 py-2',
        doc.isActive ? 'bg-(--color-surface)' : 'bg-(--color-paper-soft)',
      )}
    >
      <div className="flex items-center gap-2">
        {canWrite && (
          <div className="flex flex-none flex-col">
            <button
              type="button"
              disabled={busy || !canMoveUp}
              onClick={() => onMove(doc.id, 'up')}
              aria-label={`Subir ${doc.name}`}
              className="text-(--color-ink-faint) enabled:hover:text-(--color-ink) disabled:opacity-30"
            >
              <ArrowUp size={13} />
            </button>
            <button
              type="button"
              disabled={busy || !canMoveDown}
              onClick={() => onMove(doc.id, 'down')}
              aria-label={`Bajar ${doc.name}`}
              className="text-(--color-ink-faint) enabled:hover:text-(--color-ink) disabled:opacity-30"
            >
              <ArrowDown size={13} />
            </button>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'truncate text-[12.5px] font-medium text-(--color-ink)',
                !doc.isActive && 'opacity-60',
              )}
            >
              {doc.name}
            </span>
            {!doc.isActive && (
              <span className="flex-none rounded-lg bg-(--color-surface-3) px-1.5 py-px text-[9.5px] font-semibold text-(--color-ink-soft)">
                jubilado
              </span>
            )}
          </div>
          <p className="m-0 text-[11px] leading-snug text-(--color-ink-faint)">
            {doc.phaseCount > 0
              ? `${doc.phaseCount} fase${doc.phaseCount === 1 ? '' : 's'} lo piden${
                  doc.blockingPhaseCount > 0
                    ? ` (${doc.blockingPhaseCount} bloqueante${doc.blockingPhaseCount === 1 ? '' : 's'})`
                    : ''
                }`
              : 'Ninguna fase lo pide hoy'}
            {' · '}
            {doc.documentCount > 0
              ? `${doc.documentCount} documento${doc.documentCount === 1 ? '' : 's'} cargado${doc.documentCount === 1 ? '' : 's'}`
              : 'sin documentos cargados'}
            {hiddenHistoricalCount > 0
              ? ` · ${hiddenHistoricalCount} referencia${hiddenHistoricalCount === 1 ? '' : 's'} adicional${hiddenHistoricalCount === 1 ? '' : 'es'} en el historial`
              : ''}
          </p>
          {onSetPurpose ? (
            <label className="mt-1 flex items-center gap-1.5 text-[11px] text-(--color-ink-faint)">
              Se usa como
              <select
                value={purpose ?? ''}
                disabled={!canWrite || busy}
                aria-label={`Se usa como: ${doc.name}`}
                onChange={(e) => onSetPurpose(doc, e.target.value || null)}
                className="select !h-7 !w-auto !py-0 !text-[11.5px]"
              >
                <option value="">—</option>
                {Object.entries(DOCUMENT_TYPE_PURPOSE_LABEL).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </label>
          ) : (
            purpose != null && (
              <span className="badge mt-1 !text-[10px]">
                {DOCUMENT_TYPE_PURPOSE_LABEL[purpose] ?? purpose}
              </span>
            )
          )}
        </div>

        {canWrite && (
          <div className="flex flex-none items-center gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => onSetActive(doc, !doc.isActive)}
              className="btn btn-ghost btn-sm !text-[11.5px]"
            >
              {doc.isActive ? (
                'Jubilar'
              ) : (
                <>
                  <RotateCw size={12} /> Reactivar
                </>
              )}
            </button>
            {canDelete && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onDelete(doc)}
                className="btn btn-ghost btn-sm !text-[11.5px] text-(--color-rust-ink)"
              >
                <Trash2 size={12} /> Eliminar
              </button>
            )}
          </div>
        )}
      </div>

      {onSetExpiry && (
        // Una clave por versión del tipo: si cambió (aquí o en otra pestaña y se recargó), el
        // borrador vuelve a lo guardado.
        <DocumentTypeExpiryFields
          key={`${doc.id}:${doc.updatedAt}`}
          documentTypeName={doc.name}
          expiry={doc.expiry}
          canWrite={canWrite}
          busy={busy}
          onSave={(choice) => onSetExpiry(doc, choice)}
        />
      )}
    </div>
  )
}
