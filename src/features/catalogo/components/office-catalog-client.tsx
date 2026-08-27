'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Building2 } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { deleteOfficeVehicle } from '@/features/catalogo/actions/office-actions'
import { fetchOfficeVehicleForEdit } from '@/features/catalogo/queries/office-vehicle-edit.client'
import type { OfficeVehicleCard as Card } from '@/features/catalogo/types'
import type { OfficeVehicle } from '@/types/database'
import { OfficeVehicleCard } from './office-vehicle-card'
import { OfficeVehicleDetail } from './office-vehicle-detail'
import { OfficeVehicleModal } from './office-vehicle-modal'

/**
 * Grid del catálogo Oficina + los tres diálogos que necesita (ficha, editor y
 * confirmación de borrado).
 *
 * Recibe las filas ya resueltas por la página (Server Component): acá no se
 * consulta Supabase para el listado. Lo único que se pide desde el browser es
 * la ficha completa al abrir el editor, y las fotos al abrir el detalle.
 */
export function OfficeCatalogClient({
  rows,
  canManage,
}: {
  rows: Card[]
  canManage: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()

  const [detail, setDetail] = useState<Card | null>(null)
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('catalog-office')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<OfficeVehicle | null>(null)
  const [busy, setBusy] = useState(false)

  function openCreate() {
    setEditing(null)
    setEditorOpen(true)
  }

  async function openEdit(id: string) {
    setBusy(true)
    try {
      const full = await fetchOfficeVehicleForEdit(id)
      if (!full) {
        toast.error('No se encontró el vehículo.')
        return
      }
      setEditing(full)
      setEditorOpen(true)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo abrir el editor')
    } finally {
      setBusy(false)
    }
  }

  async function remove(v: Card) {
    const ok = await confirm(
      `¿Eliminar "${v.title}"? También se borrarán sus fotos.`,
      { title: 'Eliminar vehículo', confirmLabel: 'Eliminar' },
    )
    if (!ok) {
      return
    }
    setBusy(true)
    const res = await deleteOfficeVehicle(v.id)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Vehículo eliminado')
    router.refresh()
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={openCreate}
            disabled={busy}
            className="btn btn-copper btn-sm gap-1"
          >
            <Plus size={15} /> Nuevo vehículo
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={<Building2 size={32} />}
          title="Sin vehículos en oficina"
          description={
            canManage
              ? 'Añade el primer vehículo listo para vender.'
              : 'Todavía no hay vehículos cargados en este catálogo.'
          }
          action={
            canManage ? (
              <button
                type="button"
                onClick={openCreate}
                className="btn btn-copper btn-sm gap-1"
              >
                <Plus size={15} /> Nuevo vehículo
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {rows.map((v) => {
            const visitedAt = visited.at('catalog-office', v.id)
            return (
              <OfficeVehicleCard
                key={v.id}
                vehicle={v}
                canManage={canManage}
                visitedAt={visitedAt}
                isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
                onOpen={() => {
                  markVisited('catalog-office', v.id)
                  setDetail(v)
                }}
                onEdit={() => void openEdit(v.id)}
                onDelete={() => void remove(v)}
              />
            )
          })}
        </div>
      )}

      {detail && (
        <OfficeVehicleDetail
          vehicle={detail}
          open={detail !== null}
          onClose={() => setDetail(null)}
        />
      )}

      {editorOpen && (
        <OfficeVehicleModal
          open={editorOpen}
          onClose={() => setEditorOpen(false)}
          vehicle={editing}
        />
      )}

      {dialog}
    </div>
  )
}
