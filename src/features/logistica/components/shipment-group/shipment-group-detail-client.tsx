'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  Package,
  PackageCheck,
  Pencil,
  Receipt,
} from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { offeredTargetStates, type PhaseTransition } from '@/lib/phase-targets'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import {
  applyShipmentGroupArrival,
  applyShipmentGroupTransition,
  previewShipmentGroupTransition,
  setVehicleShipmentReference,
} from '../../actions/shipment-group-actions'
import {
  fetchVehicleShipmentReference,
  searchShipmentGroupVehicles,
} from '../../queries/shipment-group-vehicles.client'
import { uploadShipmentGroupDocument } from '../../queries/shipment-group-documents.client'
import type { ShipmentGroupVehicleReadiness } from '../../queries/shipment-group-readiness'
import type { ShipmentCustomsSummary } from '../../queries/customs'
import {
  groupLockNotice,
  groupScopeNotice,
  inCourseVehicles,
  shipmentGroupKey,
} from '../../lib/shipment-groups'
import type {
  BulkTransitionApplyInput,
  EntityVehicleRow,
  ShipmentGroupDetail,
} from '../../types'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
} from '@/types/database'
import {
  BulkStateChangeModal,
  CommonDocumentModal,
  EntityVehiclesPanel,
  useEntitySelection,
  type EntityVehicleRowMeta,
} from '../shared'
import { CustomsSummaryCard } from './customs-summary-card'
import { GroupTransportCard } from './group-transport-card'
import { GroupTransportModal } from './group-transport-modal'
import { ProrateFreightModal } from './prorate-freight-modal'

/**
 * La mitad interactiva de `/logistica/embarques/grupo?ref=…`: dueña de la selección y de los
 * modales. La página es un Server Component que sólo consulta y baja datos por props.
 *
 * Un embarque es el grupo de vehículos con la misma referencia (paso de Embarques, H4–H7):
 *  - **Agregar / quitar** un vehículo es escribir o vaciar su referencia (H4: la base lo deja sólo
 *    en las fases con «Se puede asignar contenedor»).
 *  - **Editar transporte** escribe naviera, puertos y fechas de todos los vehículos en curso, todo
 *    o nada, con la oferta del flujo (H5, H7).
 *  - **Marcar llegó** mueve de fase por `change_vehicle_state()`, ofreciendo sólo las fases a las
 *    que el grafo deja ir (H6).
 *  - Prorrateo de flete, documento común y avance en lote, como antes, sobre los vehículos del grupo.
 */
export function ShipmentGroupDetailClient({
  detail,
  readiness,
  customsSummary,
  canWriteTransport,
  canWriteExpenses,
  canWriteDocuments,
  offer,
  contactCompanies,
  documentTypes,
  expenseCategories,
  boardStates,
  activeStates,
  transitions,
  scopedSearch = true,
}: {
  detail: ShipmentGroupDetail
  readiness: Map<string, ShipmentGroupVehicleReadiness>
  customsSummary: ShipmentCustomsSummary
  canWriteTransport: boolean
  canWriteExpenses: boolean
  canWriteDocuments: boolean
  offer: FlowTransportOptions | null
  contactCompanies: { id: string; name: string }[]
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  boardStates: VehicleState[]
  /** Las fases activas: de ahí salen los destinos de «Marcar llegó», filtrados por el grafo. */
  activeStates: VehicleState[]
  transitions: PhaseTransition[]
  /** Sin `logistics.read.all`: los buscadores de «Agregar vehículo» ofrecen
   *  sólo los propios (H11). Por defecto recorta. */
  scopedSearch?: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [editOpen, setEditOpen] = useState(false)
  const [prorateOpen, setProrateOpen] = useState(false)
  const [commonDocOpen, setCommonDocOpen] = useState(false)
  const [bulkStateOpen, setBulkStateOpen] = useState(false)
  const [arrivalOpen, setArrivalOpen] = useState(false)

  const { reference, vehicles } = detail
  const inCourse = inCourseVehicles(vehicles)
  const lockNotice = groupLockNotice(detail.lockedVehicles)
  const scopeNotice = groupScopeNotice(detail.outOfScopeVehicles)
  const memberIds = useMemo(
    () => new Set(vehicles.map((v) => v.vehicleId)),
    [vehicles],
  )

  const selection = useEntitySelection(vehicles)
  const selectedVehicles = vehicles.filter((v) =>
    selection.selectedIds.has(v.vehicleId),
  )
  const scope: EntityVehicleRow[] =
    selectedVehicles.length > 0 ? selectedVehicles : vehicles

  // «Marcar llegó» actúa sobre los vehículos en curso (de la selección, o todos): uno terminado ya
  // llegó. Ofrece sólo las fases a las que el grafo deja ir desde las suyas (la unión).
  const arrivalVehicles = inCourseVehicles(
    selectedVehicles.length > 0 ? selectedVehicles : vehicles,
  )
  const arrivalStates = offeredTargetStates(
    activeStates,
    arrivalVehicles.flatMap((v) =>
      v.currentStateId ? [v.currentStateId] : [],
    ),
    transitions,
  )

  // El destino del pie: sólo se nombra una fase cuando TODOS los seleccionados resuelven a la misma.
  const targets = new Set(
    selectedVehicles.map(
      (v) => readiness.get(v.vehicleId)?.nextState?.id ?? '',
    ),
  )
  const sharedTarget =
    targets.size === 1 && !targets.has('')
      ? (readiness.get(selectedVehicles[0]!.vehicleId)?.nextState ?? null)
      : null

  const rowMeta = new Map<string, EntityVehicleRowMeta>(
    vehicles.map((v) => {
      const r = readiness.get(v.vehicleId)
      return [
        v.vehicleId,
        {
          ...(r?.note ? { note: r.note } : {}),
          ...(r?.noteTone ? { noteTone: r.noteTone } : {}),
          ...(r?.freight
            ? { trailing: fmtFreight(r.freight.amount, r.freight.currency) }
            : {}),
          detail: v.containerNumber
            ? `Contenedor ${v.containerNumber}`
            : 'Sin contenedor',
        },
      ]
    }),
  )

  async function addVehicle(vehicleId: string) {
    const previous = await fetchVehicleShipmentReference(vehicleId)
    if (
      previous &&
      shipmentGroupKey(previous) !== shipmentGroupKey(reference)
    ) {
      const accepted = await confirm(
        `Ese vehículo está en el embarque ${previous}. Si lo agregás acá, pasa de ${previous} a ${reference}: su referencia cambia.`,
        { title: 'Pasar de embarque', confirmLabel: `Pasar a ${reference}` },
      )
      if (!accepted) {
        return { error: 'No se cambió nada.' }
      }
    }
    const res = await setVehicleShipmentReference({ vehicleId, reference })
    if (res.ok) {
      router.refresh()
    }
    return res
  }

  async function removeVehicle(vehicleId: string) {
    const res = await setVehicleShipmentReference({
      vehicleId,
      reference: null,
    })
    if (res.ok) {
      router.refresh()
    }
    return res
  }

  return (
    <>
      {dialog}

      {canWriteTransport && (
        <div className="card flex flex-wrap items-center gap-2.5 px-4 py-3.5 sm:px-5">
          <div className="min-w-0 flex-1 text-[13px] text-(--color-ink-soft)">
            {inCourse.length === 0
              ? 'Todos los vehículos de este embarque terminaron su recorrido.'
              : `${inCourse.length === 1 ? '1 vehículo en curso' : `${inCourse.length} vehículos en curso`}.`}
          </div>
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            disabled={
              lockNotice != null ||
              scopeNotice != null ||
              detail.editableCount === 0
            }
            className="btn btn-secondary btn-sm"
          >
            <Pencil size={13} /> Editar transporte
          </button>
          <button
            type="button"
            onClick={() => setArrivalOpen(true)}
            disabled={arrivalVehicles.length === 0}
            className="btn btn-copper btn-sm"
          >
            <PackageCheck size={13} />
            {selectedVehicles.length > 0
              ? `Marcar llegó (${arrivalVehicles.length})`
              : 'Marcar llegó'}
          </button>
          {lockNotice && (
            <p
              data-group-locked
              role="status"
              className="m-0 w-full rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
            >
              {lockNotice}
            </p>
          )}
          {scopeNotice && (
            <p
              data-group-out-of-scope
              role="status"
              className="m-0 w-full rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
            >
              {scopeNotice}
            </p>
          )}
        </div>
      )}

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <EntityVehiclesPanel
          vehicles={vehicles}
          canWrite={canWriteTransport || canWriteExpenses || canWriteDocuments}
          canManageVehicles={canWriteTransport}
          onAddVehicle={addVehicle}
          onRemoveVehicle={removeVehicle}
          search={(query, offset) =>
            searchShipmentGroupVehicles(query, offset, scopedSearch)
          }
          excludedIds={memberIds}
          addPlaceholder="Buscar vehículo para agregar al embarque…"
          addHint="Se ofrecen los vehículos en fases donde se puede asignar contenedor y referencia. Agregarlo carga la referencia del embarque en su transporte."
          emptyMessage="Sin vehículos en este embarque."
          excludeHint=""
          confirmRemoveMessage={(row: EntityVehicleRow) =>
            `¿Sacar ${row.name} (lote ${row.lot}) del embarque? Se vacía su referencia de embarque; el resto de su transporte se conserva.`
          }
          addedToast="Vehículo agregado al embarque"
          removedToast="Vehículo sacado del embarque"
          heading={`${vehicles.length === 1 ? 'El vehículo' : `Los ${vehicles.length} vehículos`} del embarque`}
          rowMeta={rowMeta}
          {...(canWriteTransport ? { selection } : {})}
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
                  onClick={() => setProrateOpen(true)}
                  className="btn btn-secondary btn-sm"
                >
                  <Receipt size={13} /> Prorratear flete
                </button>
              )}
              {canWriteDocuments && (
                <button
                  type="button"
                  onClick={() => setCommonDocOpen(true)}
                  className="btn btn-secondary btn-sm"
                >
                  <Package size={13} /> Documento común
                </button>
              )}
              {canWriteTransport && (
                <button
                  type="button"
                  onClick={() => setBulkStateOpen(true)}
                  className="btn btn-secondary btn-sm"
                >
                  <ArrowRight size={13} /> Avanzar en lote
                </button>
              )}
            </>
          }
        />

        <div className="flex flex-col gap-3.5">
          <GroupTransportCard
            vehicles={inCourse.length > 0 ? inCourse : vehicles}
          />
          <CustomsSummaryCard summary={customsSummary} />
        </div>
      </div>

      {editOpen && (
        <GroupTransportModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          reference={reference}
          editableCount={detail.editableCount}
          lastUpdatedAt={detail.lastUpdatedAt}
          transports={inCourse.map((v) => v.transport)}
          offer={offer}
        />
      )}
      <ProrateFreightModal
        open={prorateOpen}
        onClose={() => setProrateOpen(false)}
        reference={reference}
        vehicles={scope}
        expenseCategories={expenseCategories}
        contactCompanies={contactCompanies}
      />
      <CommonDocumentModal
        open={commonDocOpen}
        onClose={() => setCommonDocOpen(false)}
        vehicleCount={scope.length}
        documentTypes={documentTypes}
        onUpload={(file, documentTypeId, expiry) =>
          uploadShipmentGroupDocument({
            reference,
            vehicleIds: scope.map((v) => v.vehicleId),
            documentTypeId,
            file,
            expiry,
          })
        }
      />
      <BulkStateChangeModal
        open={bulkStateOpen}
        onClose={() => setBulkStateOpen(false)}
        vehicles={scope}
        states={boardStates}
        onPreview={previewShipmentGroupTransition}
        onApply={applyShipmentGroupTransition}
        onApplied={selection.clear}
        scopeLabel={
          selectedVehicles.length > 0 ? 'seleccionados' : 'del embarque'
        }
        {...(selectedVehicles.length > 0 && sharedTarget
          ? { presetToStateId: sharedTarget.id }
          : {})}
      />
      <BulkStateChangeModal
        open={arrivalOpen}
        onClose={() => setArrivalOpen(false)}
        title="Marcar llegó"
        vehicles={arrivalVehicles}
        states={arrivalStates}
        noStatesMessage="El flujo no deja ir a ninguna fase desde las de estos vehículos. Revisá las transiciones en Configuración → Flujos."
        onPreview={previewShipmentGroupTransition}
        onApply={(rows: BulkTransitionApplyInput[], toStateId, note) =>
          applyShipmentGroupArrival(reference, rows, toStateId, note)
        }
        onApplied={selection.clear}
        scopeLabel="en curso"
      />
    </>
  )
}

/** `1234.5` + `usd` → `$1.235`. La columna es angosta: sin decimales. */
function fmtFreight(amount: number, currency: string): string {
  const symbol = currency === 'bob' ? 'Bs ' : '$'
  return `${symbol}${Math.round(amount).toLocaleString('es-BO')}`
}
