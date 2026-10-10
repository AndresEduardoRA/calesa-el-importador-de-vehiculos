'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import { CatalogEntryForm } from '@/features/repuestos/components/catalogos/catalog-entry-form'
import { CatalogEntryRow } from '@/features/repuestos/components/catalogos/catalog-entry-row'
import {
  splitEntries,
  swapNeighborId,
} from '@/features/repuestos/lib/catalog-entries'
import {
  createDocumentType,
  deleteDocumentType,
  setDocumentTypeActive,
  swapDocumentTypeOrder,
  updateDocumentType,
} from '../../actions/document-type-actions'
import type {
  CatalogActionResult,
  DocumentTypeCatalog,
  DocumentTypeEntry,
} from '../../types'

/**
 * `/china/tipos-de-documento`: el catálogo propio de tipos de documento de las unidades China (C5,
 * decisión #6 de §14), con la forma de una tarjeta de `/repuestos/catalogos` y **sus mismas filas y
 * formulario** (presentacionales: los importa de `repuestos`, donde sólo dependen de una entrada de
 * catálogo con `{ id, name, description, sortOrder, isActive }`).
 *
 * Dueño del estado de las mutaciones —ocupado, error, confirmación de borrado—. El patrón de
 * refresco del repo: la action revalida en el servidor (y su respuesta ya trae la pantalla nueva) y
 * acá se avisa con un `toast`; sólo un rechazo pide `router.refresh()`. Un error se muestra arriba de la lista, junto al formulario que lo causó; los
 * mensajes son los de la base, ya en castellano. Los desactivados se muestran aparte: son los que
 * explican por qué un tipo ya no aparece al subir un archivo.
 */
export function DocumentTypesScreen({
  catalog,
  canWrite,
}: {
  catalog: DocumentTypeCatalog
  canWrite: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { active, inactive } = splitEntries(catalog.entries)

  /** Corre una action; devuelve si salió bien (los formularios lo usan para cerrarse o quedarse
   *  abiertos con lo escrito). */
  async function run(
    action: () => Promise<CatalogActionResult>,
    okMessage: string,
  ): Promise<boolean> {
    setBusy(true)
    setError(null)
    const res = await action()
    setBusy(false)
    if (res.error) {
      setError(res.error)
      // Un rechazo también refresca: si el tipo ya no existe o cambió su estado en otra pestaña, la
      // pantalla tiene que dejar de mostrarlo.
      router.refresh()
      return false
    }
    toast.success(okMessage)
    return true
  }

  async function handleDelete(entry: DocumentTypeEntry) {
    const ok = await confirm(
      `¿Eliminar «${entry.name}»? No se puede deshacer. Si solo querés que deje de ofrecerse, desactivalo.`,
      { title: 'Eliminar tipo de documento', confirmLabel: 'Eliminar' },
    )
    if (!ok) {
      return
    }
    await run(() => deleteDocumentType(entry.id), 'Tipo eliminado')
  }

  function row(entry: DocumentTypeEntry) {
    const up = entry.isActive ? swapNeighborId(active, entry.id, 'up') : null
    const down = entry.isActive
      ? swapNeighborId(active, entry.id, 'down')
      : null
    return (
      <CatalogEntryRow
        key={entry.id}
        entry={entry}
        canWrite={canWrite}
        busy={busy}
        referenceCount={catalog.referenceCounts[entry.id] ?? 0}
        canMoveUp={up != null}
        canMoveDown={down != null}
        onUpdate={(name, description) =>
          run(
            () => updateDocumentType(entry.id, name, description),
            'Cambios guardados',
          )
        }
        onSetActive={(next) =>
          void run(
            () => setDocumentTypeActive(entry.id, next),
            next ? 'Tipo reactivado' : 'Tipo desactivado',
          )
        }
        onMove={(direction) => {
          const neighbor = direction === 'up' ? up : down
          if (neighbor) {
            void run(
              () => swapDocumentTypeOrder(entry.id, neighbor),
              'Orden actualizado',
            )
          }
        }}
        onDelete={() => void handleDelete(entry)}
      />
    )
  }

  return (
    <>
      <section
        aria-labelledby="china-document-types"
        className="card max-w-2xl space-y-3 p-4 sm:p-5"
      >
        <header>
          <h2
            id="china-document-types"
            className="m-0 text-[15px] font-semibold text-(--color-ink)"
          >
            Tipos de documento de China
          </h2>
          <p className="m-0 mt-0.5 text-[12px] leading-relaxed text-(--color-ink-faint)">
            Los documentos que lleva una unidad: el BL, la factura de la
            fábrica, el DUI… Una fase puede pedir uno aprobado para dejar entrar
            a la unidad.
          </p>
        </header>

        {error && (
          <p role="alert" className="m-0 text-[12.5px] text-(--color-rust-ink)">
            {error}
          </p>
        )}

        {catalog.entries.length === 0 && (
          <p className="m-0 text-[12px] text-(--color-ink-faint)">
            {canWrite
              ? 'Todavía no hay ningún tipo cargado. Agregá el primero abajo.'
              : 'Todavía no hay ningún tipo cargado. Los carga quien administra los tipos de documento.'}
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
                  const ok = await run(
                    () => createDocumentType(name, description),
                    'Tipo creado',
                  )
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
                <Plus size={13} className="mr-1 inline" /> Agregar tipo de
                documento
              </button>
            )}
          </div>
        )}
      </section>
      {dialog}
    </>
  )
}
