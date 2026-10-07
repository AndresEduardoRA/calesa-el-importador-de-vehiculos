'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FileStack, Lock, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { EmptyState } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { fmtDate } from '@/lib/dates'
import { aforoBadgeClass, aforoLabel } from '../lib/aforo'
import {
  CUSTOMS_AFORO_LOCK_HINT,
  customsEditNotice,
  customsWindowHintFor,
  isCustomsLocked,
  type CustomsWindow,
} from '../lib/customs-window'
import type {
  AddableCustomsDeclaration,
  VehicleCustomsDeclaration,
} from '../queries/vehicle-customs'
import type { ActionResult } from '../types'
import { AddToCustomsModal } from './add-to-customs-modal'
import { CustomsDeclarationFormModal } from './customs-form-modal'

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}): React.ReactNode {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-(--color-ink-faint)">{label}</span>
      <span className="text-right font-medium">{children ?? '—'}</span>
    </div>
  )
}

function Hint({ children }: { children: React.ReactNode }): React.ReactNode {
  return (
    <p className="flex items-start gap-1.5 pt-2 text-xs text-(--color-ink-faint)">
      <Lock size={12} className="mt-0.5 shrink-0" />
      {children}
    </p>
  )
}

export interface VehicleCustomsCardProps {
  /** El vehículo de la ficha. */
  vehicleId: string
  declaration: VehicleCustomsDeclaration | null
  /** La ventana de la fase actual (H8); `null` sin fase o sin permiso de escribir. */
  customsWindow?: CustomsWindow | null
  /** Las declaraciones abiertas a las que sumarlo; vacío si no se ofrece sumar. */
  addable: AddableCustomsDeclaration[]
  brokers: { id: string; name: string }[]
  canWrite: boolean
  /**
   * Las actions de `customs-actions.ts` tal cual, con su orden de argumentos: la tarjeta sabe el
   * vehículo y la declaración, así que la página no las ata con `.bind` (que depende del orden de cada
   * una y no lo comprueba el tipo: dos `string` se pueden cruzar).
   */
  onCreate: (vehicleId: string, fd: FormData) => Promise<ActionResult>
  onAdd: (declarationId: string, vehicleId: string) => Promise<ActionResult>
  onUpdate: (declarationId: string, fd: FormData) => Promise<ActionResult>
  onRemove: (declarationVehicleId: string) => Promise<ActionResult>
}

/**
 * La tarjeta «Declaración de aduana» de `/logistica/vehiculo/[id]`: la declaración se gestiona desde
 * la ficha como el transporte (`VehicleTransportCard`). Una DUI ampara varios vehículos, así que
 * desde acá se puede crear una que ya incluya éste, sumarlo a una existente, editar los datos de la
 * DUI (que valen para todos sus vehículos) y sacarlo de ella. Borrar la declaración entera sigue
 * sólo en `/logistica/declaraciones/[id]`.
 *
 * `canWrite` es la única bifurcación de permisos: sin ella la tarjeta es de sólo lectura. Lo que
 * traba una acción, y se dice junto a ella en vez de esconderla:
 *  - la ventana de la fase (`customsWindow`, H8): meter o sacar el vehículo; los datos de la DUI no
 *    dependen de la fase;
 *  - el canal de aforo: la DUI ya está presentada, se editan sus datos pero no se suma ni se saca;
 *  - ver todos sus vehículos (`declaration.canEdit`): la política de editar lo exige.
 * Quien decide es la base; esto sólo adelanta el aviso, y un rechazo suyo (23505, 23514) se muestra
 * entero, con el mensaje que ya trae.
 */
export function VehicleCustomsCard({
  vehicleId,
  declaration,
  customsWindow,
  addable,
  brokers,
  canWrite,
  onCreate,
  onAdd,
  onUpdate,
  onRemove,
}: VehicleCustomsCardProps) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [creating, setCreating] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)

  const windowHint = canWrite ? customsWindowHintFor(customsWindow) : undefined
  const locked = canWrite && isCustomsLocked(customsWindow)
  const aforoLocked = declaration?.aforoChannel != null
  const canChangeMembership = canWrite && !locked && !aforoLocked

  async function remove(d: VehicleCustomsDeclaration) {
    const name = d.duiNumber ?? 'la declaración sin número'
    const others = d.vehicleCount - 1
    const ok = await confirm(
      others > 0
        ? `¿Sacar este vehículo de ${name}? Los otros ${others === 1 ? 'vehículo sigue' : `${others} vehículos siguen`} en ella.`
        : `¿Sacar este vehículo de ${name}? Era el único: la declaración queda vacía.`,
      { title: 'Sacar de la declaración', confirmLabel: 'Sacar' },
    )
    if (!ok) {
      return
    }
    setRemoving(true)
    const res = await onRemove(d.entityVehicleId)
    setRemoving(false)
    if (res.error) {
      toastError(res.error)
      return
    }
    toast.success('Vehículo sacado de la declaración')
    router.refresh()
  }

  return (
    <div className="card p-5">
      <h3 className="mb-3 flex items-center gap-2 font-semibold">
        <FileStack size={16} className="text-(--color-copper-ink)" />
        Declaración de aduana
      </h3>

      {declaration ? (
        <>
          {canWrite && (
            <div className="mb-2 flex flex-wrap justify-end gap-2">
              {declaration.canEdit && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="btn btn-ghost btn-sm"
                >
                  <Pencil size={14} /> Editar datos
                </button>
              )}
              {canChangeMembership && (
                <button
                  type="button"
                  onClick={() => void remove(declaration)}
                  disabled={removing}
                  className="btn btn-ghost btn-sm"
                >
                  Sacar de la declaración
                </button>
              )}
            </div>
          )}

          <div className="divide-y divide-(--color-line)">
            <Row label="Número de DUI">
              <Link
                href={`/logistica/declaraciones/${declaration.id}`}
                className="text-(--color-copper-ink) hover:underline"
              >
                {declaration.duiNumber ?? 'Sin número cargado'}
              </Link>
            </Row>
            <Row label="Canal de aforo">
              <span className={aforoBadgeClass(declaration.aforoChannel)}>
                {aforoLabel(declaration.aforoChannel)}
              </span>
            </Row>
            <Row label="Despachante">{declaration.brokerName}</Row>
            <Row label="Fecha de aceptación">
              {fmtDate(declaration.acceptedAt)}
            </Row>
            <Row label="Plazo de pago de tributos">
              {fmtDate(declaration.taxDueDate)}
            </Row>
            <Row label="Recinto aduanero">{declaration.customsWarehouse}</Row>
            <Row label="Vehículos en la declaración">
              {declaration.vehicleCount}
            </Row>
            {declaration.notes && (
              <div className="py-1.5 text-sm">
                <span className="text-(--color-ink-faint)">Notas</span>
                <p className="mt-1 whitespace-pre-wrap">{declaration.notes}</p>
              </div>
            )}
          </div>

          {windowHint ? (
            <Hint>{windowHint}</Hint>
          ) : (
            canWrite && aforoLocked && <Hint>{CUSTOMS_AFORO_LOCK_HINT}</Hint>
          )}
          {canWrite && !declaration.canEdit && (
            <Hint>
              Esta declaración ampara vehículos que no están a tu alcance: no
              podés editar sus datos desde acá.
            </Hint>
          )}

          {canWrite && declaration.canEdit && (
            <CustomsDeclarationFormModal
              open={editing}
              onClose={() => setEditing(false)}
              declaration={declaration}
              brokers={brokers}
              action={(fd) => onUpdate(declaration.id, fd)}
              notice={customsEditNotice(declaration.vehicleCount)}
            />
          )}
        </>
      ) : (
        <>
          <EmptyState
            icon={<FileStack size={24} />}
            title="Sin declaración asignada"
            {...(!canWrite
              ? {
                  description:
                    'Este vehículo todavía no está en ninguna declaración de aduana.',
                }
              : {})}
            {...(canWrite && !locked
              ? {
                  action: (
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCreating(true)}
                        className="btn btn-copper btn-sm"
                      >
                        Crear con este vehículo
                      </button>
                      {addable.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setAdding(true)}
                          className="btn btn-ghost btn-sm"
                        >
                          Sumar a una existente
                        </button>
                      )}
                    </div>
                  ),
                }
              : {})}
          />
          {windowHint && <Hint>{windowHint}</Hint>}
          {canWrite && !locked && addable.length === 0 && (
            <Hint>
              No hay una declaración abierta (sin canal de aforo) a la que
              sumarlo.
            </Hint>
          )}

          {canWrite && !locked && (
            <>
              <CustomsDeclarationFormModal
                open={creating}
                onClose={() => setCreating(false)}
                brokers={brokers}
                action={(fd) => onCreate(vehicleId, fd)}
                title="Nueva declaración con este vehículo"
              />
              <AddToCustomsModal
                open={adding}
                onClose={() => {
                  setAdding(false)
                  router.refresh()
                }}
                declarations={addable}
                action={(declarationId) => onAdd(declarationId, vehicleId)}
              />
            </>
          )}
        </>
      )}
      {dialog}
    </div>
  )
}
