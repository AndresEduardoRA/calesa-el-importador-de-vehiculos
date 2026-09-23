'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Package, Receipt } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  addVehicleToShipment,
  applyShipmentTransition,
  deleteShipments,
  previewShipmentTransition,
  removeVehicleFromShipment,
  updateShipment,
} from '../../actions/shipments-actions'
import { fetchActiveShipmentVehicleIds } from '../../queries/shipment-vehicles.client'
import { uploadShipmentDocument } from '../../queries/shipment-documents.client'
import type { ShipmentVehicleReadiness } from '../../queries/shipment-vehicle-readiness'
import type { ShipmentCustomsSummary } from '../../queries/customs'
import type { EntityVehicleRow, ShipmentDetail } from '../../types'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
} from '@/types/database'
import { ShipmentFormModal } from '../shipment-form-modal'
import {
  BulkStateChangeModal,
  CommonDocumentModal,
  EntityVehiclesPanel,
  useEntitySelection,
  type EntityVehicleRowMeta,
} from '../shared'
import { CustomsSummaryCard } from './customs-summary-card'
import { NextActionCard } from './next-action-card'
import { ProrateFreightModal } from './prorate-freight-modal'
import { ShipmentDataCard } from './shipment-data-card'

/**
 * La mitad interactiva de `/logistica/embarques/[id]`: dueña de la selección y
 * de los cuatro modales. La página es un Server Component que solo consulta y
 * baja datos por props.
 *
 * **`canManageVehicles` se partió en dos** (§B.5). Hasta G7 un solo booleano
 * gobernaba la barra entera, y mezclaba dos reglas distintas: *asignar o
 * quitar* vehículos solo tiene sentido mientras el barco no zarpó (`planned`),
 * pero *avanzar de fase* es justamente lo que se hace con un embarque en
 * tránsito — es la pantalla que el prototipo dibuja.
 */
export function ShipmentDetailClient({
  shipment,
  readiness,
  customsSummary,
  canWriteShipments,
  ports,
  contactCompanies,
  documentTypes,
  expenseCategories,
  boardStates,
}: {
  shipment: ShipmentDetail
  readiness: Map<string, ShipmentVehicleReadiness>
  customsSummary: ShipmentCustomsSummary
  canWriteShipments: boolean
  ports: { id: string; name: string }[]
  contactCompanies: { id: string; name: string }[]
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  boardStates: VehicleState[]
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [editOpen, setEditOpen] = useState(false)
  const [prorateOpen, setProrateOpen] = useState(false)
  const [commonDocOpen, setCommonDocOpen] = useState(false)
  const [bulkStateOpen, setBulkStateOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const canManageComposition =
    canWriteShipments && shipment.status === 'planned'
  const canBulkAdvance = canWriteShipments

  const selection = useEntitySelection(shipment.vehicles)
  const selectedVehicles = shipment.vehicles.filter((v) =>
    selection.selectedIds.has(v.vehicleId),
  )

  // El destino del pie. Solo se nombra una fase cuando TODOS los seleccionados
  // resuelven a la misma: con una selección mixta el prototipo no tiene
  // respuesta, y prometer un destino que vale para la mitad sería peor que
  // pedirlo. En ese caso el modal lo pregunta, como siempre.
  const targets = new Set(
    selectedVehicles.map(
      (v) => readiness.get(v.vehicleId)?.nextState?.id ?? '',
    ),
  )
  const sharedTarget =
    targets.size === 1 && !targets.has('')
      ? (readiness.get(selectedVehicles[0]!.vehicleId)?.nextState ?? null)
      : null

  const readyCount = shipment.vehicles.filter(
    (v) =>
      readiness.get(v.vehicleId)?.blockedReason == null &&
      readiness.get(v.vehicleId)?.nextState != null,
  ).length
  const blockedCount = shipment.vehicles.filter(
    (v) => readiness.get(v.vehicleId)?.blockedReason != null,
  ).length

  const rowMeta = new Map<string, EntityVehicleRowMeta>(
    shipment.vehicles.map((v) => {
      const r = readiness.get(v.vehicleId)
      return [
        v.vehicleId,
        {
          ...(r?.note ? { note: r.note } : {}),
          ...(r?.noteTone ? { noteTone: r.noteTone } : {}),
          ...(r?.freight
            ? { trailing: fmtFreight(r.freight.amount, r.freight.currency) }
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

  async function removeShipment() {
    const accepted = await confirm(
      `¿Eliminar definitivamente el embarque ${shipment.reference ?? 'sin referencia'}? Sus vehículos quedarán libres para otro embarque. Los gastos y documentos de sus fichas se conservarán.`,
      {
        title: 'Eliminar embarque',
        confirmLabel: 'Eliminar definitivamente',
      },
    )
    if (!accepted) {
      return
    }

    setDeleting(true)
    const result = await deleteShipments([shipment.id])
    if (result.error) {
      setDeleting(false)
      toast.error(result.error)
      return
    }

    toast.success('Embarque eliminado')
    router.replace('/logistica/embarques')
    router.refresh()
  }

  return (
    <>
      {dialog}
      <NextActionCard
        shipment={shipment}
        readyCount={readyCount}
        blockedCount={blockedCount}
        canWrite={canWriteShipments}
        onOpenBulk={() => setBulkStateOpen(true)}
      />

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <EntityVehiclesPanel
          vehicles={shipment.vehicles}
          canWrite={canWriteShipments}
          canManageVehicles={canManageComposition}
          onAddVehicle={(vehicleId) =>
            addVehicleToShipment(shipment.id, vehicleId).then(
              refreshAfterMutation,
            )
          }
          onRemoveVehicle={(shipmentVehicleId) =>
            removeVehicleFromShipment(shipmentVehicleId).then(
              refreshAfterMutation,
            )
          }
          fetchExcludedIds={fetchActiveShipmentVehicleIds}
          emptyMessage="Sin vehículos consolidados todavía."
          confirmRemoveMessage={(row: EntityVehicleRow) =>
            `¿Quitar ${row.name} (lote ${row.lot}) del embarque?`
          }
          addedToast="Vehículo agregado al embarque"
          removedToast="Vehículo quitado del embarque"
          excludeHint="Los vehículos ya asignados a otro embarque activo no se pueden
            volver a elegir; si igual se intenta, el servidor lo rechaza."
          heading={`${shipment.vehicles.length === 1 ? 'El vehículo' : `Los ${shipment.vehicles.length} vehículos`} del embarque`}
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
              <button
                type="button"
                onClick={() => setProrateOpen(true)}
                className="btn btn-secondary btn-sm"
              >
                <Receipt size={13} /> Prorratear flete
              </button>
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
                disabled={shipment.vehicles.length === 0}
                className="btn btn-secondary btn-sm"
              >
                <ArrowRight size={13} /> Avanzar en lote
              </button>
            </>
          }
        />

        <div className="flex flex-col gap-3.5">
          <CustomsSummaryCard summary={customsSummary} />
          <ShipmentDataCard
            shipment={shipment}
            canWrite={canWriteShipments}
            onEdit={() => setEditOpen(true)}
            onDelete={removeShipment}
            deleting={deleting}
          />
        </div>
      </div>

      <ShipmentFormModal
        open={editOpen}
        onClose={() => {
          setEditOpen(false)
          router.refresh()
        }}
        shipment={shipment}
        ports={ports}
        carriers={contactCompanies}
        action={updateShipment.bind(null, shipment.id)}
      />
      <ProrateFreightModal
        open={prorateOpen}
        onClose={() => setProrateOpen(false)}
        shipmentId={shipment.id}
        shipmentReference={shipment.reference}
        vehicles={shipment.vehicles}
        expenseCategories={expenseCategories}
        contactCompanies={contactCompanies}
      />
      <CommonDocumentModal
        open={commonDocOpen}
        onClose={() => setCommonDocOpen(false)}
        vehicleCount={shipment.vehicles.length}
        documentTypes={documentTypes}
        onUpload={(file, documentTypeId) =>
          uploadShipmentDocument({
            shipmentId: shipment.id,
            vehicleIds: shipment.vehicles.map((v) => v.vehicleId),
            documentTypeId,
            file,
          })
        }
      />
      {/* El lote opera sobre la selección; sin nada marcado, sobre todos. Es
          la puerta que ya existía («Avanzar en lote» de la barra) y la que el
          pie de selección abre con el destino ya resuelto. */}
      <BulkStateChangeModal
        open={bulkStateOpen}
        onClose={() => setBulkStateOpen(false)}
        vehicles={
          selectedVehicles.length > 0 ? selectedVehicles : shipment.vehicles
        }
        states={boardStates}
        onPreview={previewShipmentTransition}
        onApply={applyShipmentTransition}
        onApplied={selection.clear}
        scopeLabel={selectedVehicles.length > 0 ? 'seleccionados' : 'activos'}
        {...(selectedVehicles.length > 0 && sharedTarget
          ? { presetToStateId: sharedTarget.id }
          : {})}
      />
    </>
  )
}

/** `1234.5` + `usd` → `$1.235`. La columna es angosta: sin decimales. */
function fmtFreight(amount: number, currency: string): string {
  const symbol = currency === 'bob' ? 'Bs ' : '$'
  return `${symbol}${Math.round(amount).toLocaleString('es-BO')}`
}
