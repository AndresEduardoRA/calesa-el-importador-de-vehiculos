'use client'

import Link from 'next/link'
import { Trash2 } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { PhaseOutOfRuleNotice } from '@/components/ui/phase-out-of-rule-notice'
import { containerAdvanceNotice } from '@/lib/container-window'
import type { EntityOutOfRule } from '@/lib/phase-out-of-rule'
import { useConfirm } from '@/components/ui/use-confirm'
import type {
  DocumentRequirement,
  DocumentTypeOption,
  PartDocument,
  ProjectWait,
} from '../../lib/item-documents'
import {
  itemContainerWindow,
  normalizeContainer,
} from '../../lib/item-container-window'
import { itemPhaseLock, type ItemFieldValue } from '../../lib/item-fields'
import type {
  ItemActionResult,
  ItemOptions,
  ItemTimeline,
  PartTransition,
  PedidoState,
  ProjectItem,
} from '../../types'
import { AddNoteForm } from './add-note-form'
import { ItemDocumentsPanel } from './documentos'
import { ItemFieldsPanel } from './item-fields-panel'
import { ItemMoveForm } from './item-move-form'
import { ItemStockSection } from './item-stock-section'
import { ItemTimelineList } from './item-timeline-list'

/**
 * El drawer de un repuesto (`?item=` en la URL): su fase y cómo moverla con una
 * nota, **todos** sus campos, y **una sola línea de tiempo** con los cambios de
 * fase y las notas sueltas. Ocupa la pantalla en un teléfono (el `Drawer`
 * compartido es `w-full` hasta `max-w-xl`).
 *
 * Se dibuja con los datos de la hoja (`item`, que ya incluye lo editado), así que
 * abre al instante; la línea de tiempo llega del servidor y mientras tanto se
 * dice que está cargando. **Documentos (B6)**: entre la fase y los campos, porque
 * son lo que destraba la fase siguiente: lo que pide la próxima fase y los
 * archivos del repuesto (`ItemDocumentsPanel`). `returnHref` sólo viene cuando el drawer **era la
 * entrada** (se llegó con `?item=` desde la hoja de pedidos): ofrece volver ahí
 * con los filtros intactos (`returnTo`).
 */
export function ItemDrawer({
  projectId,
  item,
  open,
  onClose,
  returnHref,
  options,
  states,
  transitions,
  canEdit,
  canAdvance,
  vehicleLinked,
  documents,
  documentRequirements,
  blockingFieldKeysByState = {},
  vehicleContainer = null,
  outOfRule = null,
  waits,
  documentTypes,
  canWriteDocuments,
  onDocumentsChanged,
  timeline,
  onSaveField,
  onSetTravelsWithVehicle,
  onInvalid,
  onMove,
  onDelete,
  onMarkSurplus,
  onAddNote,
  onDeleteNote,
}: {
  projectId: string
  item: ProjectItem | null
  open: boolean
  onClose: () => void
  returnHref: string | null
  options: ItemOptions
  states: readonly PedidoState[]
  transitions: readonly PartTransition[]
  canEdit: boolean
  canAdvance: boolean
  /** El proyecto tiene un vehículo del sistema con el que viajar (T2). */
  vehicleLinked: boolean
  /** Los archivos de ESTE repuesto. */
  documents: readonly PartDocument[]
  documentRequirements: readonly DocumentRequirement[]
  /** Los datos que cada fase pide como bloqueantes (H2): sin ellos no hay aviso junto a los campos. */
  blockingFieldKeysByState?: Readonly<Record<string, readonly string[]>>
  /** El contenedor del vehículo (o de la unidad) del proyecto (H9): con él se compara el del repuesto al pasar a «Viaja con el vehículo». */
  vehicleContainer?: string | null
  /** Lo que le falta a ESTE repuesto para cumplir su fase actual (H3); `null` = la cumple. */
  outOfRule?: EntityOutOfRule | null
  /** Las esperas de las fases al vehículo del proyecto (E2). */
  waits: readonly ProjectWait[]
  documentTypes: readonly DocumentTypeOption[]
  /** `parts.document.write`: subir, aprobar, rechazar y borrar. */
  canWriteDocuments: boolean
  onDocumentsChanged: () => void
  timeline: ItemTimeline | null
  onSaveField: (itemId: string, key: string, value: ItemFieldValue) => void
  onSetTravelsWithVehicle: (itemId: string, travels: boolean) => void
  onInvalid: (message: string) => void
  onMove: (
    itemId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<ItemActionResult>
  onDelete: (itemId: string) => Promise<ItemActionResult>
  onMarkSurplus: (itemId: string, note: string) => Promise<ItemActionResult>
  onAddNote: (
    itemId: string,
    body: string,
    happenedOn: string | null,
  ) => Promise<boolean>
  onDeleteNote: (noteId: string) => Promise<void>
}) {
  const { confirm, dialog } = useConfirm()

  const current = item ? states.find((s) => s.id === item.stateId) : undefined
  const reachable = item
    ? transitions
        .filter((t) => t.fromStateId === item.stateId)
        .map((t) => states.find((s) => s.id === t.toStateId))
        .filter((s): s is PedidoState => s != null && s.isActive)
    : []
  const ready = item != null && timeline?.itemId === item.id

  async function handleDelete() {
    if (!item) {
      return
    }
    const ok = await confirm(
      `¿Borrar «${String(item.values.description)}»? Sólo se puede borrar un repuesto que no tiene historial; esto no se puede deshacer.`,
      { title: 'Borrar repuesto', confirmLabel: 'Borrar' },
    )
    if (ok) {
      await onDelete(item.id)
    }
  }

  async function handleDeleteNote(noteId: string) {
    const ok = await confirm('¿Borrar esta nota?', {
      title: 'Borrar nota',
      confirmLabel: 'Borrar',
    })
    if (ok) {
      await onDeleteNote(noteId)
    }
  }

  return (
    <>
      <Drawer
        open={open && item != null}
        onClose={onClose}
        size="xl"
        title={item ? String(item.values.description) : 'Repuesto'}
        headerExtra={
          returnHref ? (
            <Link href={returnHref} className="btn btn-ghost btn-sm">
              <span aria-hidden>←</span> Volver
            </Link>
          ) : undefined
        }
      >
        {item && (
          <div className="space-y-6">
            <section aria-label="Fase">
              <ItemMoveForm
                key={`${item.id}-${item.stateId}`}
                current={current}
                reachable={reachable}
                canAdvance={canAdvance}
                containerNoticeFor={(toId) => {
                  const target = reachable.find((s) => s.id === toId)
                  return target
                    ? containerAdvanceNotice({
                        flow: 'parts',
                        window: itemContainerWindow(item, states),
                        targetName: target.name,
                        targetNeedsContainer:
                          (blockingFieldKeysByState[toId] ?? []).includes(
                            'item.container_number',
                          ) &&
                          normalizeContainer(item.values.container) == null,
                      })
                    : null
                }}
                onMove={(to, note) => onMove(item.id, to, note)}
              />
            </section>

            {outOfRule && <PhaseOutOfRuleNotice outOfRule={outOfRule} />}

            <ItemStockSection
              key={`stock-${item.id}-${item.surplusAt ?? ''}`}
              projectId={projectId}
              item={item}
              canEdit={canEdit}
              onMark={onMarkSurplus}
            />

            <ItemDocumentsPanel
              key={`documentos-${item.id}`}
              projectId={projectId}
              item={item}
              states={states}
              transitions={transitions}
              requirements={documentRequirements}
              waits={waits}
              documentTypes={documentTypes}
              documents={documents}
              canWrite={canWriteDocuments}
              onChanged={onDocumentsChanged}
            />

            <ItemFieldsPanel
              key={item.id}
              item={item}
              options={options}
              canEdit={canEdit}
              vehicleLinked={vehicleLinked}
              phaseLock={itemPhaseLock(item, states, blockingFieldKeysByState)}
              containerWindow={itemContainerWindow(item, states)}
              vehicleContainer={vehicleContainer}
              onSaveField={onSaveField}
              onSetTravelsWithVehicle={onSetTravelsWithVehicle}
              onInvalid={onInvalid}
            />

            <section aria-label="Línea de tiempo" className="space-y-3">
              <h3 className="text-[11px] font-semibold tracking-[0.08em] text-(--color-ink-faint) uppercase">
                Línea de tiempo
              </h3>
              {canEdit && (
                <AddNoteForm
                  key={item.id}
                  onAdd={(body, date) => onAddNote(item.id, body, date)}
                />
              )}
              {ready && timeline ? (
                <ItemTimelineList
                  entries={timeline.entries}
                  currentUserId={timeline.currentUserId}
                  canEdit={canEdit}
                  onDeleteNote={(id) => void handleDeleteNote(id)}
                />
              ) : (
                <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
                  Cargando la línea de tiempo…
                </p>
              )}
            </section>

            {canEdit && (
              <section
                aria-label="Borrar"
                className="border-t border-(--color-line) pt-4"
              >
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="btn btn-ghost btn-sm text-(--color-rust-ink)"
                >
                  <Trash2 size={13} aria-hidden /> Borrar repuesto
                </button>
                <p className="m-0 mt-1.5 text-[11.5px] text-(--color-ink-faint)">
                  Sólo se puede borrar un repuesto sin historial: si ya cambió
                  de fase o tiene notas, se mueve a una fase final.
                </p>
              </section>
            )}
          </div>
        )}
      </Drawer>
      {dialog}
    </>
  )
}
