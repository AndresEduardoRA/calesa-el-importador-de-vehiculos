'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, Loader2, Truck } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import {
  addVehicleToCustomsDeclaration,
  applyCustomsTransition,
  previewCustomsTransition,
  removeVehicleFromCustomsDeclaration,
  updateCustomsDeclaration,
} from '../../actions/customs-actions'
import { fetchCustomsDeclarationDetail } from '../../queries/customs-detail.client'
import { uploadCustomsDocument } from '../../queries/customs-documents.client'
import type {
  CustomsDeclarationDetail,
  CustomsDeclarationListItem,
} from '../../types'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
} from '@/types/database'
import { CustomsDeclarationFormModal } from '../customs-form-modal'
import { BulkStateChangeModal, CommonDocumentModal } from '../shared'
import { ResumenTab } from './resumen-tab'
import { VehiculosTab } from './vehiculos-tab'
import { AllocateExpenseModal } from '../customs-page/allocate-expense-modal'

export function CustomsDrawer({
  declaration,
  onClose,
  canWriteCustoms,
  brokers,
  documentTypes,
  expenseCategories,
  boardStates,
}: {
  declaration: CustomsDeclarationListItem | null
  onClose: () => void
  canWriteCustoms: boolean
  brokers: { id: string; name: string }[]
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  boardStates: VehicleState[]
}) {
  const router = useRouter()
  const [detail, setDetail] = useState<CustomsDeclarationDetail | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [allocateOpen, setAllocateOpen] = useState(false)
  const [commonDocOpen, setCommonDocOpen] = useState(false)
  const [bulkStateOpen, setBulkStateOpen] = useState(false)

  // Mismo criterio que el drawer operativo del vehículo: descarta el anterior durante
  // el render, no dentro del efecto (evita el warning de cascading-render).
  const [prevDeclarationId, setPrevDeclarationId] = useState<string | null>(
    null,
  )
  if ((declaration?.id ?? null) !== prevDeclarationId) {
    setPrevDeclarationId(declaration?.id ?? null)
    setDetail(null)
  }
  const loading = declaration !== null && detail === null

  useEffect(() => {
    if (!declaration) {
      return
    }
    let canceled = false
    fetchCustomsDeclarationDetail(declaration.id).then((d) => {
      if (!canceled) {
        setDetail(d)
      }
    })
    return () => {
      canceled = true
    }
  }, [declaration])

  function refetch() {
    if (declaration) {
      fetchCustomsDeclarationDetail(declaration.id).then(setDetail)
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
              declaration={detail}
              brokerName={declaration?.brokerName ?? null}
              canWrite={canWriteCustoms}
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
              declaration={detail}
              canWrite={canWriteCustoms}
              onAddVehicle={async (vehicleId) => {
                const res = await addVehicleToCustomsDeclaration(
                  detail.id,
                  vehicleId,
                )
                if (res.ok) {
                  refetch()
                  router.refresh()
                }
                return res
              }}
              onRemoveVehicle={async (declarationVehicleId) => {
                const res =
                  await removeVehicleFromCustomsDeclaration(
                    declarationVehicleId,
                  )
                if (res.ok) {
                  refetch()
                  router.refresh()
                }
                return res
              }}
              onOpenAllocate={() => setAllocateOpen(true)}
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
        open={declaration !== null}
        onClose={onClose}
        title={declaration?.duiNumber ?? 'Declaración'}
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
          <DetailTabs tabs={tabs} ariaLabel="Detalle de la declaración" />
        )}
      </Drawer>

      {detail && (
        <>
          <CustomsDeclarationFormModal
            open={editOpen}
            onClose={() => {
              setEditOpen(false)
              refetch()
            }}
            declaration={detail}
            brokers={brokers}
            action={updateCustomsDeclaration.bind(null, detail.id)}
          />
          <AllocateExpenseModal
            open={allocateOpen}
            onClose={() => setAllocateOpen(false)}
            mode="gasto"
            canWriteDocuments={false}
            declarationId={detail.id}
            declarationDuiNumber={detail.duiNumber}
            vehicles={detail.vehicles}
            expenseCategories={expenseCategories}
            contactCompanies={brokers}
            defaultContactCompanyId={detail.brokerCompanyId}
          />
          <CommonDocumentModal
            open={commonDocOpen}
            onClose={() => setCommonDocOpen(false)}
            vehicleCount={detail.vehicles.length}
            documentTypes={documentTypes}
            onUpload={(file, documentTypeId) =>
              uploadCustomsDocument({
                declarationId: detail.id,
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
            onPreview={previewCustomsTransition}
            onApply={applyCustomsTransition}
          />
        </>
      )}
    </>
  )
}
