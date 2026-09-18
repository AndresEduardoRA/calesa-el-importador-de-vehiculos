'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Building2 } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { useUrlState } from '@/hooks/use-url-state'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { deleteOfficeVehicle } from '@/features/catalogo/actions/office-actions'
import { OFFICE_DELETE_BLOCKED_REASON } from '@/features/catalogo/lib/office-delete-gate'
import { fetchOfficeVehicleForEdit } from '@/features/catalogo/queries/office-vehicle-edit.client'
import { officeWebVisibility } from '@/features/catalogo/lib/web-visibility'
import type {
  OfficeStatus,
  OfficeVehicleCard as Card,
} from '@/features/catalogo/types'
import type { OfficeVehicle } from '@/types/database'
import { OfficeVehicleCard } from './office-vehicle-card'
import { OfficeQuickDrawer } from './office-quick-drawer'
import { OfficeVehicleModal } from './office-vehicle-modal'

/**
 * Grid del catálogo Oficina + los diálogos que necesita (drawer de detalle,
 * editor y confirmación de borrado).
 *
 * Recibe las filas ya resueltas por la página (Server Component): acá no se
 * consulta Supabase para el listado. Lo único que se pide desde el browser es
 * la ficha completa al abrir el editor, y las fotos al abrir la tab Fotos del
 * drawer.
 */
export function OfficeCatalogClient({
  rows,
  canManage,
  quoteReady,
  deleteBlockedIds = [],
  showOffice,
}: {
  rows: Card[]
  canManage: boolean
  quoteReady?: boolean | undefined
  /** Ids con una cotización `kind='final'` — Eliminar va deshabilitado. */
  deleteBlockedIds?: string[] | undefined
  /**
   * `web_settings.show_office`. La vitrina de Oficina lo exige junto con
   * `is_public`, `is_active` y `status = 'available'`: sin él no se puede
   * decir si publicar tiene efecto visible.
   */
  showOffice: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const deleteBlockedSet = useMemo(
    () => new Set(deleteBlockedIds),
    [deleteBlockedIds],
  )

  // Qué vehículo está abierto vive en la URL (`?ovid=`): volver desde el menú,
  // recargar o compartir el enlace reabre el mismo detalle.
  const [detailId, setDetailId] = useUrlState('ovid', { history: 'push' })
  const detail = detailId ? (rows.find((v) => v.id === detailId) ?? null) : null
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('catalog-office')

  // El id puede quedar huérfano al cambiar de filtro o de página.
  useEffect(() => {
    if (detailId && !detail) {
      setDetailId(null)
    }
  }, [detailId, detail, setDetailId])
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<OfficeVehicle | null>(null)
  const [busy, setBusy] = useState(false)

  // El botón "+" de la fila de búsqueda (fuera de este componente, ver
  // `NewVehicleButton`) abre el editor escribiendo `?nuevo=1`. El ref marca
  // que ESTA apertura vino de la URL, para no interferir con aperturas
  // locales (EmptyState, editar una fila): si el param desaparece por fuera
  // (Back) solo cerramos si fuimos nosotros quienes lo abrimos por URL.
  const [nuevoParam, setNuevoParam] = useUrlState('nuevo', {
    history: 'push',
  })
  const openedViaUrl = useRef(false)

  useEffect(() => {
    if (canManage && nuevoParam === '1') {
      openedViaUrl.current = true
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEditing(null)
      setEditorOpen(true)
      // `nuevo` gana sobre `ovid`: abrir "+" es una acción deliberada de
      // empezar de cero, tiene sentido incluso con un detalle abierto, y
      // evita apilar el modal de alta sobre el drawer de detalle.
      setDetailId(null)
    } else if (openedViaUrl.current && nuevoParam !== '1') {
      openedViaUrl.current = false
      setEditorOpen(false)
    }
  }, [canManage, nuevoParam, setDetailId])

  function closeEditor() {
    openedViaUrl.current = false
    setEditorOpen(false)
    setEditing(null)
    if (nuevoParam) {
      setNuevoParam(null)
    }
  }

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
    if (deleteBlockedSet.has(v.id)) {
      toast.error(OFFICE_DELETE_BLOCKED_REASON)
      return
    }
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
    setDetailId(null)
    router.refresh()
  }

  function visibilityOf(v: Card) {
    return officeWebVisibility({
      isPublic: v.is_public,
      isActive: v.is_active,
      deletedAt: v.deleted_at,
      status: (v.status as OfficeStatus) ?? 'available',
      priceUsd: v.price_usd,
      imageCount: v.images.length,
      showcaseOn: showOffice,
    })
  }

  return (
    <div className="space-y-4">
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
        <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-6">
          {rows.map((v) => {
            const visitedAt = visited.at('catalog-office', v.id)
            return (
              <OfficeVehicleCard
                key={v.id}
                vehicle={v}
                visitedAt={visitedAt}
                isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
                webVisibility={visibilityOf(v)}
                onOpen={() => {
                  markVisited('catalog-office', v.id)
                  setDetailId(v.id)
                }}
              />
            )
          })}
        </div>
      )}

      <OfficeQuickDrawer
        vehicle={detail}
        {...(detail ? { webVisibility: visibilityOf(detail) } : {})}
        onClose={() => setDetailId(null)}
        tabParam="otab"
        quoteReady={quoteReady}
        canManage={canManage}
        onSaved={() => router.refresh()}
        onEdit={detail ? () => void openEdit(detail.id) : undefined}
        onDelete={detail ? () => void remove(detail) : undefined}
        deleteDisabled={detail ? deleteBlockedSet.has(detail.id) : false}
        deleteDisabledReason={
          detail && deleteBlockedSet.has(detail.id)
            ? OFFICE_DELETE_BLOCKED_REASON
            : null
        }
        busy={busy}
      />

      {editorOpen && (
        <OfficeVehicleModal
          open={editorOpen}
          onClose={closeEditor}
          vehicle={editing}
        />
      )}

      {dialog}
    </div>
  )
}
