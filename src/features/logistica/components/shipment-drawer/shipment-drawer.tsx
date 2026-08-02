'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, Loader2, Truck } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import {
  addVehicleToShipment,
  applyShipmentTransition,
  previewShipmentTransition,
  removeVehicleFromShipment,
  updateShipment,
} from '../../actions/shipments-actions'
import { fetchShipmentDetail } from '../../queries/shipment-detail.client'
import { uploadShipmentDocument } from '../../queries/shipment-documents.client'
import type { ShipmentDetail, ShipmentListItem } from '../../types'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
} from '@/types/database'
import { ShipmentFormModal } from '../shipment-form-modal'
import { BulkStateChangeModal, CommonDocumentModal } from '../shared'
import { ResumenTab } from './resumen-tab'
import { VehiculosTab } from './vehiculos-tab'
import { ProrateFreightModal } from './prorate-freight-modal'

export function ShipmentDrawer({
  shipment,
  onClose,
  canWriteShipments,
  ports,
  contactCompanies,
  documentTypes,
  expenseCategories,
  boardStates,
}: {
  shipment: ShipmentListItem | null
  onClose: () => void
  canWriteShipments: boolean
  ports: { id: string; name: string }[]
  contactCompanies: { id: string; name: string }[]
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  boardStates: VehicleState[]
}) {
  const router = useRouter()
  const [detail, setDetail] = useState<ShipmentDetail | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [prorateOpen, setProrateOpen] = useState(false)
  const [commonDocOpen, setCommonDocOpen] = useState(false)
  const [bulkStateOpen, setBulkStateOpen] = useState(false)

  // Descarta el detalle del embarque anterior en cuanto cambia la
  // selección, durante el render (no dentro del efecto) — mismo criterio que
  // el espejo optimista de OperationsBoard/OpportunitiesBoard. `detail` en
  // null mientras `shipment` no lo es ya ES el estado "cargando": no hace
  // falta un booleano aparte (evitar un setState síncrono en el cuerpo del
  // efecto, que dispara un warning de cascading-render).
  const [prevShipmentId, setPrevShipmentId] = useState<string | null>(null)
  if ((shipment?.id ?? null) !== prevShipmentId) {
    setPrevShipmentId(shipment?.id ?? null)
    setDetail(null)
  }
  const loading = shipment !== null && detail === null

  useEffect(() => {
    if (!shipment) {
      return
    }
    let canceled = false
    fetchShipmentDetail(shipment.id).then((d) => {
      if (!canceled) {
        setDetail(d)
      }
    })
    return () => {
      canceled = true
    }
  }, [shipment])

  function refetch() {
    if (shipment) {
      fetchShipmentDetail(shipment.id).then(setDetail)
    }
  }

  const tabs: DetailTabItem[] = detail
    ? [
        {
          key: 'resumen',
          label: 'Resumen',
          showLabel: false,
          icon: <FileText size={14} />,
          content: (
            <ResumenTab
              shipment={detail}
              carrierName={shipment?.carrierName ?? null}
              originPortName={shipment?.originPortName ?? null}
              destinationPortName={shipment?.destinationPortName ?? null}
              canWrite={canWriteShipments}
              onEdit={() => setEditOpen(true)}
            />
          ),
        },
        {
          key: 'vehiculos',
          label: 'Vehículos',
          showLabel: false,
          icon: <Truck size={14} />,
          ...(detail.vehicles.length > 0
            ? { count: detail.vehicles.length }
            : {}),
          content: (
            <VehiculosTab
              shipment={detail}
              canWrite={canWriteShipments}
              onAddVehicle={async (vehicleId) => {
                const res = await addVehicleToShipment(detail.id, vehicleId)
                if (res.ok) {
                  refetch()
                  router.refresh()
                }
                return res
              }}
              onRemoveVehicle={async (shipmentVehicleId) => {
                const res = await removeVehicleFromShipment(shipmentVehicleId)
                if (res.ok) {
                  refetch()
                  router.refresh()
                }
                return res
              }}
              onOpenProrate={() => setProrateOpen(true)}
              onOpenCommonDocument={() => setCommonDocOpen(true)}
              onOpenBulkStateChange={() => setBulkStateOpen(true)}
            />
          ),
        },
      ]
    : []

  return (
    <>
      <Drawer
        open={shipment !== null}
        onClose={onClose}
        title={shipment?.reference ?? 'Embarque'}
        size="lg"
      >
        {loading || !detail ? (
          <div className="flex justify-center py-10">
            <Loader2
              size={20}
              className="animate-spin text-(--color-ink-faint)"
            />
          </div>
        ) : (
          <DetailTabs tabs={tabs} ariaLabel="Detalle del embarque" />
        )}
      </Drawer>

      {detail && (
        <>
          <ShipmentFormModal
            open={editOpen}
            onClose={() => {
              setEditOpen(false)
              refetch()
            }}
            shipment={detail}
            ports={ports}
            carriers={contactCompanies}
            action={updateShipment.bind(null, detail.id)}
          />
          <ProrateFreightModal
            open={prorateOpen}
            onClose={() => setProrateOpen(false)}
            shipmentId={detail.id}
            shipmentReference={detail.reference}
            vehicles={detail.vehicles}
            expenseCategories={expenseCategories}
            contactCompanies={contactCompanies}
          />
          <CommonDocumentModal
            open={commonDocOpen}
            onClose={() => setCommonDocOpen(false)}
            vehicleCount={detail.vehicles.length}
            documentTypes={documentTypes}
            onUpload={(file, documentTypeId) =>
              uploadShipmentDocument({
                shipmentId: detail.id,
                vehicleIds: detail.vehicles.map((v) => v.vehicleId),
                documentTypeId,
                file,
              })
            }
          />
          <BulkStateChangeModal
            open={bulkStateOpen}
            onClose={() => setBulkStateOpen(false)}
            vehicles={detail.vehicles}
            states={boardStates}
            onPreview={previewShipmentTransition}
            onApply={applyShipmentTransition}
          />
        </>
      )}
    </>
  )
}
