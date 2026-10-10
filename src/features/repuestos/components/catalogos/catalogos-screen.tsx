'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createCatalogEntry,
  deleteCatalogEntry,
  setCatalogEntryActive,
  swapCatalogEntryOrder,
  updateCatalogEntry,
} from '../../actions/catalog-actions'
import { PARTS_CATALOGS, type PartsCatalogKey } from '../../lib/parts-catalogs'
import type {
  ActionResult,
  PartsCatalogData,
  PartsCatalogEntry,
} from '../../types'
import { CatalogCard } from './catalog-card'

/**
 * `/repuestos/catalogos`: los cinco catálogos, uno al lado del otro.
 *
 * Dueño del estado de las mutaciones —ocupado, error por catálogo,
 * confirmación de borrado—; las tarjetas son presentación. El patrón de
 * refresco del repo: la action revalida en el servidor (y su respuesta ya trae
 * la pantalla nueva) y acá se avisa con un `toast`; sólo un rechazo pide
 * `router.refresh()`.
 *
 * Un error se muestra en la tarjeta del catálogo donde ocurrió (no arriba de
 * todo): un nombre repetido se lee junto al formulario que lo causó. Los
 * mensajes son los de la base, ya en castellano.
 */
export function CatalogosScreen({
  catalogs,
  canWrite,
}: {
  catalogs: PartsCatalogData[]
  canWrite: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<
    Partial<Record<PartsCatalogKey, string>>
  >({})

  /** Corre una action; devuelve si salió bien (los formularios lo usan para
   *  cerrarse o quedarse abiertos con lo escrito). */
  async function run(
    catalog: PartsCatalogKey,
    action: () => Promise<ActionResult>,
    okMessage: string,
  ): Promise<boolean> {
    setBusy(true)
    setErrors((prev) => {
      const next = { ...prev }
      delete next[catalog]
      return next
    })
    const res = await action()
    setBusy(false)
    if (res.error) {
      setErrors((prev) => ({ ...prev, [catalog]: res.error }))
      // Un rechazo también refresca: si el valor ya no existe o cambió su
      // estado en otra pestaña, la pantalla tiene que dejar de mostrarlo.
      router.refresh()
      return false
    }
    toast.success(okMessage)
    return true
  }

  async function handleDelete(
    catalog: PartsCatalogKey,
    entry: PartsCatalogEntry,
  ) {
    const ok = await confirm(
      `¿Eliminar «${entry.name}»? No se puede deshacer. Si solo querés que deje de ofrecerse, desactivalo.`,
      { title: 'Eliminar valor', confirmLabel: 'Eliminar' },
    )
    if (!ok) {
      return
    }
    await run(
      catalog,
      () => deleteCatalogEntry(catalog, entry.id),
      'Valor eliminado',
    )
  }

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        {PARTS_CATALOGS.map((def) => {
          const data = catalogs.find((c) => c.key === def.key) ?? {
            key: def.key,
            entries: [],
            referenceCounts: {},
          }
          return (
            <CatalogCard
              key={def.key}
              def={def}
              data={data}
              canWrite={canWrite}
              busy={busy}
              error={errors[def.key] ?? null}
              onCreate={(name, description) =>
                run(
                  def.key,
                  () => createCatalogEntry(def.key, name, description),
                  'Valor creado',
                )
              }
              onUpdate={(entry, name, description) =>
                run(
                  def.key,
                  () =>
                    updateCatalogEntry(def.key, entry.id, name, description),
                  'Cambios guardados',
                )
              }
              onSetActive={(entry, isActive) =>
                void run(
                  def.key,
                  () => setCatalogEntryActive(def.key, entry.id, isActive),
                  isActive ? 'Valor reactivado' : 'Valor desactivado',
                )
              }
              onMove={(entry, neighborId) =>
                void run(
                  def.key,
                  () => swapCatalogEntryOrder(def.key, entry.id, neighborId),
                  'Orden actualizado',
                )
              }
              onDelete={(entry) => void handleDelete(def.key, entry)}
            />
          )
        })}
      </div>
      {dialog}
    </>
  )
}
