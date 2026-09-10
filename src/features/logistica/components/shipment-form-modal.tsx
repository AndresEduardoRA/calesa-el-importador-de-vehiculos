'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { boliviaDateKey, parseDateOnly } from '@/lib/dates'
import type { ActionResult, ShipmentDetail } from '../types'

/** Instante timestamptz (ancla a medianoche Bolivia) → día calendario Bolivia,
 *  para sembrar el picker con el mismo día que ve el usuario en el resto de
 *  la UI (ver docs/fechas-inventario.md §4). */
function toPickerDate(iso: string | null | undefined): Date | null {
  return iso ? parseDateOnly(boliviaDateKey(iso)) : null
}

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: 'planned', label: 'Planificado' },
  { value: 'in_transit', label: 'En tránsito' },
  { value: 'arrived', label: 'Arribado' },
  { value: 'closed', label: 'Cerrado' },
]

/** Alta/edición de un embarque. Mismo patrón que ExpenseFormModal (vehiculos). */
export function ShipmentFormModal({
  open,
  onClose,
  shipment,
  ports,
  carriers,
  action,
}: {
  open: boolean
  onClose: () => void
  /** Si viene, el modal edita este embarque; si no, crea uno nuevo. */
  shipment?: ShipmentDetail | null
  ports: { id: string; name: string }[]
  carriers: { id: string; name: string }[]
  action: (fd: FormData) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)

  async function submit(fd: FormData) {
    setSaving(true)
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(shipment ? 'Embarque actualizado' : 'Embarque creado')
    router.refresh()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={shipment ? 'Editar embarque' : 'Nuevo embarque'}
    >
      <form action={submit} className="space-y-3">
        <Field label="Referencia (booking / BL)">
          <input
            name="reference"
            type="text"
            defaultValue={shipment?.reference ?? ''}
            className="input"
            placeholder="Ej. MSCU1234567"
          />
        </Field>

        <Field label="Naviera / forwarder">
          <select
            name="carrier_company_id"
            defaultValue={shipment?.carrierCompanyId ?? ''}
            className="select"
          >
            <option value="">Sin especificar</option>
            {carriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {carriers.length === 0 && (
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              Sin navieras cargadas.{' '}
              <Link
                href="/configuracion/contactos"
                className="font-medium text-(--color-copper-ink) hover:underline"
              >
                Administrar navieras
              </Link>
            </p>
          )}
        </Field>

        {ports.length === 0 && (
          <p className="text-xs text-(--color-ink-faint)">
            Sin puertos cargados.{' '}
            <Link
              href="/configuracion/puertos"
              className="font-medium text-(--color-copper-ink) hover:underline"
            >
              Administrar puertos
            </Link>
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Puerto de origen">
            <select
              name="origin_port_id"
              defaultValue={shipment?.originPortId ?? ''}
              className="select"
            >
              <option value="">Sin especificar</option>
              {ports.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Puerto de destino">
            <select
              name="destination_port_id"
              defaultValue={shipment?.destinationPortId ?? ''}
              className="select"
            >
              <option value="">Sin especificar</option>
              {ports.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Estado">
          <select
            name="status"
            defaultValue={shipment?.status ?? 'planned'}
            className="select"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Salida (ETD)">
            <DateTimePicker
              mode="date"
              name="departure_at"
              defaultValue={toPickerDate(shipment?.departureAt)}
            />
          </Field>
          <Field label="Llegada estimada (ETA)">
            <DateTimePicker
              mode="date"
              name="eta"
              defaultValue={toPickerDate(shipment?.eta)}
            />
          </Field>
          <Field label="Arribo real">
            <DateTimePicker
              mode="date"
              name="arrived_at"
              defaultValue={toPickerDate(shipment?.arrivedAt)}
            />
          </Field>
        </div>

        <Field label="Notas">
          <textarea
            name="notes"
            rows={2}
            defaultValue={shipment?.notes ?? ''}
            className="input"
          />
        </Field>

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="submit"
            disabled={saving}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />} Guardar
            embarque
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  )
}
