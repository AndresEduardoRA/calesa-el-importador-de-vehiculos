'use client'

import { useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { phaseLockHintFor, type PhaseLock } from '@/lib/phase-lock'
import {
  BODYWORK_CURRENCIES,
  type BodyworkShop,
  type VehicleBodyworkStatus,
} from '../lib/bodywork'
import type { SaveBodyworkResult } from '../actions/vehicle-bodywork-actions'

/**
 * El modal «Chapería del vehículo»: presupuesto, moneda, chapista y notas. Guarda TODO junto por
 * `set_vehicle_bodywork` (la única puerta), con el `updated_at` que la tarjeta vio. Si otra pestaña
 * guardó entretanto la base responde `PT409`: el modal no se cierra, muestra el mensaje y ofrece
 * «Recargar» (lo que se ve ya no es lo que hay; guardar de nuevo pisaría lo del otro).
 *
 * Las opciones del chapista son los talleres compartidos de Contactos MÁS el ya guardado si no está
 * entre ellos (pasó a privado, perdió la categoría): si no se suma, guardar sin tocar el campo lo
 * vaciaría porque el navegador no puede seleccionar un `<option>` que no existe.
 *
 * Paso 3b: junto al presupuesto o al chapista que la fase ACTUAL pide de forma bloqueante aparece
 * «Lo pide la fase «X»: no se puede dejar vacío» (`phaseLock`, como en Transporte). Quien rechaza
 * es la base (H2); esto sólo adelanta su mensaje. «Chapería pagada (umbral)» no avisa acá: un
 * presupuesto que sube no se frena, deja al vehículo fuera de regla.
 */
export function VehicleBodyworkFormModal({
  open,
  onClose,
  onReload,
  status,
  shopOptions,
  action,
  phaseLock = null,
}: {
  open: boolean
  onClose: () => void
  /** Cierra y vuelve a leer la ficha (tras guardar o tras un conflicto). */
  onReload: () => void
  status: VehicleBodyworkStatus | null
  shopOptions: readonly BodyworkShop[]
  action: (fd: FormData) => Promise<SaveBodyworkResult>
  /** Lo que la fase actual pide de forma bloqueante (`null` sin fase o sin nada que pedir). */
  phaseLock?: PhaseLock | null
}) {
  const [saving, setSaving] = useState(false)
  const budgetLock = phaseLockHintFor(
    phaseLock,
    'bodywork.budget',
    status?.budgetAmount != null,
  )
  const shopLock = phaseLockHintFor(
    phaseLock,
    'bodywork.shop',
    status?.shop != null,
  )
  const [conflict, setConflict] = useState<string | null>(null)

  const saved = status?.shop ?? null
  const options =
    saved && !shopOptions.some((o) => o.id === saved.id)
      ? [...shopOptions, saved]
      : shopOptions

  async function submit(fd: FormData) {
    setSaving(true)
    const res = await action(fd)
    setSaving(false)
    if ('error' in res) {
      toastError(res.error)
      if (res.conflict) {
        setConflict(res.error)
      }
      return
    }
    toast.success('Chapería actualizada')
    onReload()
  }

  function close() {
    setConflict(null)
    onClose()
  }

  return (
    <Modal open={open} onClose={close} title="Chapería del vehículo">
      <form action={submit} className="space-y-3">
        <input
          type="hidden"
          name="expected_updated_at"
          value={status?.updatedAt ?? ''}
        />
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field
            label="Presupuesto"
            hint={
              budgetLock
                ? `${budgetLock} 0 = no lleva chapería.`
                : 'Vacío = todavía sin presupuesto. 0 = no lleva chapería.'
            }
          >
            <input
              name="budget_amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              defaultValue={status?.budgetAmount ?? ''}
              className="input"
            />
          </Field>
          <Field label="Moneda">
            <select
              name="budget_currency"
              defaultValue={status?.budgetCurrency ?? 'USD'}
              className="select"
            >
              {BODYWORK_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field
          label="Chapista"
          hint={
            shopLock ??
            (options.length === 0
              ? 'No hay talleres en Contactos: marcá una categoría como «Talleres» y sumale las empresas.'
              : undefined)
          }
        >
          <select
            name="shop_company_id"
            defaultValue={saved?.id ?? ''}
            className="select"
          >
            <option value="">Sin chapista</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Notas">
          <textarea
            name="notes"
            maxLength={2000}
            rows={3}
            defaultValue={status?.notes ?? ''}
            className="input"
          />
        </Field>

        {conflict && (
          <div
            role="alert"
            className="space-y-2 rounded border border-(--color-line) bg-(--color-surface-2) p-3 text-sm"
          >
            <p className="m-0">{conflict}</p>
            <button
              type="button"
              onClick={() => {
                setConflict(null)
                onReload()
              }}
              className="btn btn-copper btn-sm"
            >
              <RefreshCw size={14} /> Recargar
            </button>
          </div>
        )}

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="submit"
            disabled={saving || conflict != null}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />} Guardar
          </button>
          <button
            type="button"
            onClick={close}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  )
}
