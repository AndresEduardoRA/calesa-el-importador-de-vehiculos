'use client'

import { useMemo, useOptimistic, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { parseAsString, useQueryState } from 'nuqs'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { movePartItem } from '../../actions/item-actions'
import {
  createPartItem,
  deletePartItem,
  updatePartItemField,
} from '../../actions/item-edit-actions'
import { addPartItemNote, deletePartItemNote } from '../../actions/note-actions'
import { markPartItemSurplus } from '../../actions/stock-actions'
import {
  requirementsForNextPhases,
  summarizeItemDocuments,
  type DocumentRequirement,
  type DocumentTypeOption,
  type PartDocument,
} from '../../lib/item-documents'
import type { ItemFieldKey, ItemFieldValue } from '../../lib/item-fields'
import type {
  ItemActionResult,
  ItemOptions,
  ItemTimeline,
  PartTransition,
  PedidoState,
  ProjectItem,
} from '../../types'
import { ItemDrawer } from './item-drawer'
import { ItemsSheet } from './items-sheet'

interface FieldPatch {
  itemId: string
  key: ItemFieldKey
  value: ItemFieldValue
}

interface MoveAlert {
  description: string
  toName: string
  reason: string
}

/**
 * La hoja editable de un proyecto y el drawer de su repuesto: **dueño del
 * estado** (qué repuestos se están moviendo, el último movimiento rechazado, el
 * valor que se ve mientras se guarda) y de la URL (`?item=`, con nuqs y
 * `shallow: false` para que el servidor traiga la línea de tiempo del repuesto
 * abierto). La tabla y el drawer son presentacionales.
 *
 *  · **Guardar una celda** es optimista (`useOptimistic`): el valor nuevo se ve
 *    al instante y, si la action falla, vuelve al de antes **con un aviso**. No
 *    hay bloqueo de edición: gana la última, y quien perdió se entera al recargar.
 *  · **Mover de fase** no es optimista: se espera a la base, que puede rechazarlo
 *    (requisito faltante, rol, otro lo movió antes) y entonces el **motivo** queda
 *    a la vista (`role="alert"`) en vez de un toast que se va.
 *  · **El drawer abre al instante**, con los datos de la hoja; sólo la línea de
 *    tiempo espera al servidor. Abrirlo anota la entrada en el historial del
 *    navegador (Atrás lo cierra); cerrarlo lo reemplaza.
 *  · **`returnHref`** (de `?returnTo=`) sólo se ofrece dentro del drawer si éste
 *    **era la entrada**: se llegó con `?item=` desde la hoja de pedidos.
 */
export function ProjectWorkspace({
  projectId,
  items,
  states,
  transitions,
  options,
  documents,
  documentRequirements,
  documentTypes,
  canEdit,
  canAdvance,
  canWriteDocuments,
  timeline,
  returnHref,
}: {
  projectId: string
  items: ProjectItem[]
  states: PedidoState[]
  transitions: PartTransition[]
  options: ItemOptions
  documents: PartDocument[]
  documentRequirements: DocumentRequirement[]
  documentTypes: DocumentTypeOption[]
  canEdit: boolean
  canAdvance: boolean
  canWriteDocuments: boolean
  timeline: ItemTimeline | null
  returnHref: string | null
}) {
  const router = useRouter()
  const [itemParam, setItemParam] = useQueryState(
    'item',
    parseAsString.withOptions({ shallow: false }),
  )
  // ¿El drawer era la entrada? Se mira una sola vez, al montar.
  const [openedOnArrival] = useState(() => itemParam != null)

  const [isSaving, startTransition] = useTransition()
  const [optimisticItems, patchItem] = useOptimistic(
    items,
    (current, patch: FieldPatch) =>
      current.map((item) =>
        item.id === patch.itemId
          ? { ...item, values: { ...item.values, [patch.key]: patch.value } }
          : item,
      ),
  )
  const [movingIds, setMovingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const [moveAlert, setMoveAlert] = useState<MoveAlert | null>(null)

  const openItem = itemParam
    ? optimisticItems.find((i) => i.id === itemParam)
    : undefined
  const stateName = (id: string) => states.find((s) => s.id === id)?.name ?? '—'

  const documentsByItem = useMemo(() => {
    const map = new Map<string, PartDocument[]>()
    for (const d of documents) {
      const list = map.get(d.itemId) ?? []
      list.push(d)
      map.set(d.itemId, list)
    }
    return map
  }, [documents])
  // El indicador de cada repuesto: cuántos requisitos de la próxima fase cumple.
  const documentSummaries = useMemo(
    () =>
      new Map(
        items.map((item) => [
          item.id,
          summarizeItemDocuments(
            documentsByItem.get(item.id) ?? [],
            requirementsForNextPhases(
              item.stateId,
              states,
              transitions,
              documentRequirements,
            ),
          ),
        ]),
      ),
    [items, documentsByItem, states, transitions, documentRequirements],
  )

  function saveField(itemId: string, key: string, value: ItemFieldValue) {
    startTransition(async () => {
      patchItem({ itemId, key: key as ItemFieldKey, value })
      const result = await updatePartItemField({ itemId, field: key, value })
      if (result.error) {
        toast.error(result.error)
        return
      }
      router.refresh()
    })
  }

  /** Mueve y devuelve el resultado; refresca la hoja si salió bien. */
  async function moveItem(
    itemId: string,
    toStateId: string,
    note: string | null,
  ): Promise<ItemActionResult> {
    const item = items.find((i) => i.id === itemId)
    if (!item) {
      return { error: 'El repuesto ya no está en este proyecto. Recargá.' }
    }
    setMovingIds((prev) => new Set(prev).add(itemId))
    const result = await movePartItem({
      itemId,
      toStateId,
      expectedStateId: item.stateId,
      note,
    })
    setMovingIds((prev) => {
      const next = new Set(prev)
      next.delete(itemId)
      return next
    })
    if (!result.error) {
      toast.success(`Movido a ${stateName(toStateId)}.`)
      router.refresh()
    }
    return result
  }

  async function moveFromSheet(itemId: string, toStateId: string) {
    const item = items.find((i) => i.id === itemId)
    const result = await moveItem(itemId, toStateId, null)
    if (result.error) {
      setMoveAlert({
        description: String(item?.values.description ?? 'el repuesto'),
        toName: stateName(toStateId),
        reason: result.error,
      })
    } else {
      setMoveAlert(null)
    }
  }

  async function addItem(description: string, stateId: string | null) {
    const result = await createPartItem({ projectId, description, stateId })
    if (result.error) {
      toast.error(result.error)
      return false
    }
    router.refresh()
    return true
  }

  async function deleteItem(itemId: string): Promise<ItemActionResult> {
    const result = await deletePartItem(itemId)
    if (result.error) {
      toast.error(result.error)
      return result
    }
    toast.success('Repuesto borrado.')
    await setItemParam(null, { history: 'replace' })
    router.refresh()
    return result
  }

  async function markSurplus(
    itemId: string,
    note: string,
  ): Promise<ItemActionResult> {
    const result = await markPartItemSurplus({ itemId, note })
    if (result.error) {
      return result
    }
    toast.success('Repuesto pasado a stock.')
    router.refresh()
    return result
  }

  async function addNote(
    itemId: string,
    body: string,
    happenedOn: string | null,
  ) {
    const result = await addPartItemNote({ itemId, body, happenedOn })
    if (result.error) {
      toast.error(result.error)
      return false
    }
    toast.success('Nota agregada.')
    router.refresh()
    return true
  }

  async function deleteNote(noteId: string) {
    const result = await deletePartItemNote(noteId)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success('Nota borrada.')
    router.refresh()
  }

  // Dónde está el drawer, para quien tenga que esperarlo (los specs e2e): se abrió
  // (`open`: el servidor ya mandó la línea de tiempo de ESE repuesto), está en camino
  // (`opening`/`closing`: la navegación a `?item=` aún no terminó) o no hay (`closed`).
  // `data-saving`: hay una edición de celda en vuelo (la action y el `router.refresh()`
  // que le sigue). Un `?item=` abierto en esa ventana recibe la respuesta del refresh viejo.
  // No cambia nada de lo que ve el usuario.
  const itemState = openItem
    ? timeline?.itemId === openItem.id
      ? 'open'
      : 'opening'
    : timeline != null
      ? 'closing'
      : 'closed'

  return (
    <div
      className="min-w-0 space-y-3"
      data-item-state={itemState}
      data-saving={isSaving ? '' : undefined}
    >
      {moveAlert && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-(--color-rust)/40 bg-(--color-rust)/10 px-3 py-2 text-[13px] text-(--color-rust-ink)"
        >
          <p className="m-0 min-w-0 flex-1">
            No se pudo mover «{moveAlert.description}» a «{moveAlert.toName}»:{' '}
            {moveAlert.reason}
          </p>
          <button
            type="button"
            onClick={() => setMoveAlert(null)}
            aria-label="Cerrar el aviso"
            className="shrink-0 rounded p-0.5 hover:bg-(--color-rust)/15"
          >
            <X size={14} aria-hidden />
          </button>
        </div>
      )}

      <ItemsSheet
        items={optimisticItems}
        states={states}
        transitions={transitions}
        options={options}
        canEdit={canEdit}
        canAdvance={canAdvance}
        movingIds={movingIds}
        documentSummaries={documentSummaries}
        onOpenItem={(id) => void setItemParam(id, { history: 'push' })}
        onSaveField={saveField}
        onInvalid={(message) => toast.error(message)}
        onMove={(id, to) => void moveFromSheet(id, to)}
        onAdd={addItem}
      />

      <ItemDrawer
        projectId={projectId}
        item={openItem ?? null}
        open={itemParam != null}
        onClose={() => void setItemParam(null, { history: 'replace' })}
        returnHref={openedOnArrival ? returnHref : null}
        options={options}
        states={states}
        transitions={transitions}
        canEdit={canEdit}
        canAdvance={canAdvance}
        documents={openItem ? (documentsByItem.get(openItem.id) ?? []) : []}
        documentRequirements={documentRequirements}
        documentTypes={documentTypes}
        canWriteDocuments={canWriteDocuments}
        onDocumentsChanged={() => router.refresh()}
        timeline={timeline}
        onSaveField={saveField}
        onInvalid={(message) => toast.error(message)}
        onMove={moveItem}
        onDelete={deleteItem}
        onMarkSurplus={markSurplus}
        onAddNote={addNote}
        onDeleteNote={deleteNote}
      />
    </div>
  )
}
