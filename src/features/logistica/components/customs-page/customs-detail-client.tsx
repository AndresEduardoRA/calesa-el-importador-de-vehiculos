'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Package, Receipt } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  addVehicleToCustomsDeclaration,
  applyCustomsTransition,
  deleteCustomsDeclarations,
  previewCustomsTransition,
  removeVehicleFromCustomsDeclaration,
  updateCustomsDeclaration,
} from '../../actions/customs-actions'
import {
  fetchActiveCustomsVehicleIds,
  searchCustomsDeclarationVehicles,
} from '../../queries/customs-vehicles.client'
import { uploadCustomsDocument } from '../../queries/customs-documents.client'
import type { CustomsVehicleReadiness } from '../../queries/customs-vehicle-readiness'
import type { DeclarationTaxStatus } from '../../lib/tax-payment'
import type { CustomsDeclarationDetail, EntityVehicleRow } from '../../types'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
} from '@/types/database'
import { CustomsDeclarationFormModal } from '../customs-form-modal'
import {
  BulkStateChangeModal,
  CommonDocumentModal,
  EntityVehiclesPanel,
  useEntitySelection,
  type EntityVehicleRowMeta,
} from '../shared'
import { AllocateExpenseModal } from './allocate-expense-modal'
import { CustomsDataCard } from './customs-data-card'
import { CustomsNextActionCard } from './next-action-card'

/**
 * La mitad interactiva de `/logistica/declaraciones/[id]`: dueña de la
 * selección y de los cuatro modales. La página es un Server Component que solo
 * consulta y baja datos por props.
 *
 * **Hereda de G7 sin tocar nada**: `EntityVehiclesPanel` con su columna de
 * checkbox y su pie de selección, `useEntitySelection` y
 * `BulkStateChangeModal` llegan tal cual — eran aditivos y entidad-agnósticos
 * a propósito, y esta pantalla es la segunda entidad que los prueba.
 *
 * **`canManageVehicles` y `canBulkAdvance` son dos cosas distintas**, igual
 * que en embarques: asignar o quitar vehículos solo tiene sentido mientras la
 * aduana no asignó canal de aforo (después la DUI ya está presentada), pero
 * avanzar de fase es justamente lo que se hace con una DUI en trámite.
 */
export function CustomsDetailClient({
  declaration,
  tax,
  readiness,
  today,
  canWriteCustoms,
  canWriteExpenses,
  canWriteDocuments,
  contactCompanies,
  documentTypes,
  expenseCategories,
  boardStates,
  scopedSearch = true,
}: {
  declaration: CustomsDeclarationDetail
  tax: DeclarationTaxStatus
  readiness: Map<string, CustomsVehicleReadiness>
  today: string
  canWriteCustoms: boolean
  canWriteExpenses: boolean
  canWriteDocuments: boolean
  contactCompanies: { id: string; name: string }[]
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  boardStates: VehicleState[]
  /** Sin `logistics.read.all`: los buscadores de «Agregar vehículo» ofrecen
   *  sólo los propios (H11). Por defecto recorta. */
  scopedSearch?: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [editOpen, setEditOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [commonDocOpen, setCommonDocOpen] = useState(false)
  const [bulkStateOpen, setBulkStateOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const canManageComposition =
    canWriteCustoms && declaration.aforoChannel == null
  const canBulkAdvance = canWriteCustoms

  const selection = useEntitySelection(declaration.vehicles)
  const selectedVehicles = declaration.vehicles.filter((v) =>
    selection.selectedIds.has(v.vehicleId),
  )

  // El destino del pie. Solo se nombra una fase cuando TODOS los seleccionados
  // resuelven a la misma: con una selección mixta prometer un destino que vale
  // para la mitad sería peor que pedirlo. En ese caso lo pregunta el modal.
  const targets = new Set(
    selectedVehicles.map(
      (v) => readiness.get(v.vehicleId)?.nextState?.id ?? '',
    ),
  )
  const sharedTarget =
    targets.size === 1 && !targets.has('')
      ? (readiness.get(selectedVehicles[0]!.vehicleId)?.nextState ?? null)
      : null

  const readyCount = declaration.vehicles.filter(
    (v) =>
      readiness.get(v.vehicleId)?.blockedReason == null &&
      readiness.get(v.vehicleId)?.nextState != null,
  ).length
  const blockedCount = declaration.vehicles.filter(
    (v) => readiness.get(v.vehicleId)?.blockedReason != null,
  ).length

  const rowMeta = new Map<string, EntityVehicleRowMeta>(
    declaration.vehicles.map((v) => {
      const r = readiness.get(v.vehicleId)
      return [
        v.vehicleId,
        {
          ...(r?.note ? { note: r.note } : {}),
          ...(r?.noteTone ? { noteTone: r.noteTone } : {}),
          ...(r?.taxAmountUsd != null
            ? { trailing: fmtTax(r.taxAmountUsd, r.hasReceipt) }
            : {}),
        },
      ]
    }),
  )

  async function refreshAfterMutation(res: { ok?: boolean; error?: string }) {
    if (res.ok) {
      router.refresh()
    }
    return res
  }

  async function removeDeclaration() {
    const accepted = await confirm(
      `¿Eliminar definitivamente la declaración ${declaration.duiNumber ?? 'sin número'}? Sus vehículos quedarán libres para otra declaración. Los gastos y documentos de sus fichas se conservarán.`,
      {
        title: 'Eliminar declaración',
        confirmLabel: 'Eliminar definitivamente',
      },
    )
    if (!accepted) {
      return
    }

    setDeleting(true)
    const result = await deleteCustomsDeclarations([declaration.id])
    if (result.error) {
      setDeleting(false)
      toast.error(result.error)
      return
    }

    toast.success('Declaración eliminada')
    router.replace('/logistica/declaraciones')
    router.refresh()
  }

  return (
    <>
      {dialog}
      <CustomsNextActionCard
        declaration={declaration}
        tax={tax}
        today={today}
        canWriteCustoms={canWriteCustoms}
        canWriteExpenses={canWriteExpenses}
        readyCount={readyCount}
        blockedCount={blockedCount}
        onRegisterPayment={() => setPayOpen(true)}
        onCloseDeclaration={() => setBulkStateOpen(true)}
        onEdit={() => setEditOpen(true)}
      />

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <EntityVehiclesPanel
          vehicles={declaration.vehicles}
          canWrite={canWriteCustoms}
          canManageVehicles={canManageComposition}
          onAddVehicle={(vehicleId) =>
            addVehicleToCustomsDeclaration(declaration.id, vehicleId).then(
              refreshAfterMutation,
            )
          }
          onRemoveVehicle={(declarationVehicleId) =>
            removeVehicleFromCustomsDeclaration(declarationVehicleId).then(
              refreshAfterMutation,
            )
          }
          fetchExcludedIds={fetchActiveCustomsVehicleIds}
          search={(query, offset) =>
            searchCustomsDeclarationVehicles(query, offset, scopedSearch)
          }
          addHint="Se ofrecen los vehículos en fases donde se puede meter o sacar de una declaración (Configuración → Flujos)."
          emptyMessage="Sin vehículos amparados todavía."
          confirmRemoveMessage={(row: EntityVehicleRow) =>
            `¿Quitar ${row.name} (lote ${row.lot}) de la declaración?`
          }
          addedToast="Vehículo agregado a la declaración"
          removedToast="Vehículo quitado de la declaración"
          excludeHint="Los vehículos ya amparados por otra declaración activa no se pueden
            volver a elegir; si igual se intenta, el servidor lo rechaza."
          heading={`${declaration.vehicles.length === 1 ? 'El vehículo' : `Los ${declaration.vehicles.length} vehículos`} de la declaración`}
          rowMeta={rowMeta}
          {...(canBulkAdvance ? { selection } : {})}
          selectionAction={
            <button
              type="button"
              onClick={() => setBulkStateOpen(true)}
              className="btn btn-copper btn-sm"
            >
              <ArrowRight size={13} />
              {sharedTarget
                ? `Avanzar los ${selectedVehicles.length} a «${sharedTarget.name}»`
                : `Avanzar los ${selectedVehicles.length}`}
            </button>
          }
          toolbar={
            <>
              {canWriteExpenses && (
                <button
                  type="button"
                  onClick={() => setPayOpen(true)}
                  disabled={declaration.vehicles.length === 0}
                  className="btn btn-secondary btn-sm"
                >
                  <Receipt size={13} /> Registrar pago
                </button>
              )}
              {canWriteExpenses && (
                <button
                  type="button"
                  onClick={() => setExpenseOpen(true)}
                  disabled={declaration.vehicles.length === 0}
                  className="btn btn-secondary btn-sm"
                >
                  <Receipt size={13} /> Cargar gasto
                </button>
              )}
              <button
                type="button"
                onClick={() => setCommonDocOpen(true)}
                className="btn btn-secondary btn-sm"
              >
                <Package size={13} /> Documento común
              </button>
              <button
                type="button"
                onClick={() => setBulkStateOpen(true)}
                disabled={declaration.vehicles.length === 0}
                className="btn btn-secondary btn-sm"
              >
                <ArrowRight size={13} /> Avanzar en lote
              </button>
            </>
          }
        />

        <div className="flex flex-col gap-3.5">
          <CustomsDataCard
            declaration={declaration}
            canWrite={canWriteCustoms}
            onEdit={() => setEditOpen(true)}
            onDelete={removeDeclaration}
            deleting={deleting}
          />
        </div>
      </div>

      <CustomsDeclarationFormModal
        open={editOpen}
        onClose={() => {
          setEditOpen(false)
          router.refresh()
        }}
        declaration={declaration}
        brokers={contactCompanies}
        action={updateCustomsDeclaration.bind(null, declaration.id)}
      />
      <AllocateExpenseModal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        mode="tributos"
        canWriteDocuments={canWriteDocuments}
        declarationId={declaration.id}
        declarationDuiNumber={declaration.duiNumber}
        vehicles={declaration.vehicles}
        expenseCategories={expenseCategories}
        contactCompanies={contactCompanies}
        defaultContactCompanyId={declaration.brokerCompanyId}
      />
      <AllocateExpenseModal
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        mode="gasto"
        canWriteDocuments={canWriteDocuments}
        declarationId={declaration.id}
        declarationDuiNumber={declaration.duiNumber}
        vehicles={declaration.vehicles}
        expenseCategories={expenseCategories}
        contactCompanies={contactCompanies}
        defaultContactCompanyId={declaration.brokerCompanyId}
      />
      <CommonDocumentModal
        open={commonDocOpen}
        onClose={() => setCommonDocOpen(false)}
        vehicleCount={declaration.vehicles.length}
        documentTypes={documentTypes}
        onUpload={(file, documentTypeId, expiry) =>
          uploadCustomsDocument({
            declarationId: declaration.id,
            vehicleIds: declaration.vehicles.map((v) => v.vehicleId),
            documentTypeId,
            file,
            expiry,
          })
        }
      />
      {/* «Cerrar DUI» y «Avanzar en lote» son la misma puerta: cerrar una
          declaración es sacar sus vehículos de nacionalización. El destino no
          se cablea a la fase 023 — sale de `nextBoardPhase()`, así que sigue
          al grafo de transiciones y no a una constante. */}
      <BulkStateChangeModal
        open={bulkStateOpen}
        onClose={() => setBulkStateOpen(false)}
        vehicles={
          selectedVehicles.length > 0 ? selectedVehicles : declaration.vehicles
        }
        states={boardStates}
        onPreview={previewCustomsTransition}
        onApply={applyCustomsTransition}
        onApplied={selection.clear}
        scopeLabel={selectedVehicles.length > 0 ? 'seleccionados' : 'activos'}
        {...(selectedVehicles.length > 0 && sharedTarget
          ? { presetToStateId: sharedTarget.id }
          : {})}
        {...(tax.status !== 'pagado'
          ? {
              // El comprobante de tributos es requisito ESPERADO de la fase
              // 023 (`is_blocking = false`), así que `change_vehicle_state()`
              // no frena por esto y el lote avanza igual. Avisar y no bloquear
              // es lo correcto: inventar un bloqueo que la BD no tiene
              // contradiría §C.4.
              warning:
                'Los tributos de esta declaración no figuran pagados. El comprobante es un requisito esperado de la fase, no bloqueante: el lote va a avanzar igual.',
            }
          : {})}
      />
    </>
  )
}

/** `1234.5` → `$1.235`. La columna es angosta: sin decimales. El punto marca
 *  que el gasto tiene comprobante adjunto. */
function fmtTax(amountUsd: number, hasReceipt: boolean): string {
  const money = `$${Math.round(amountUsd).toLocaleString('es-BO')}`
  return hasReceipt ? money : `${money} *`
}
