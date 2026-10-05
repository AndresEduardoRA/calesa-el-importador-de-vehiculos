'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { phaseLockHintFor, type PhaseLock } from '@/lib/phase-lock'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { saveChinaUnitData } from '../../actions/unit-actions'

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-(--color-ink-faint)">{label}</span>
      <span className="text-right font-medium">{value ?? '—'}</span>
    </div>
  )
}

/**
 * Los datos propios de la unidad: VIN, cliente (nombre y celular) y notas. Se editan con
 * `china.unit.write` y se guardan con `saveChinaUnitData`; el modelo, la venta y la fase no se
 * editan acá. El VIN es uno de los datos que una fase puede pedir (`unit.vin`): cargarlo levanta
 * ese requisito en «Avanzar».
 */
export function UnitDataCard({
  unitId,
  vin,
  clientName,
  clientPhone,
  notes,
  phaseLock = null,
  canWrite,
}: {
  unitId: string
  vin: string | null
  clientName: string
  clientPhone: string | null
  notes: string | null
  /** Lo que la fase actual de la unidad pide y no se puede vaciar (H2); `null` sin nada que avisar. */
  phaseLock?: PhaseLock | null
  canWrite: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [pending, startTransition] = useTransition()

  function submit(fd: FormData) {
    startTransition(async () => {
      const res = await saveChinaUnitData(unitId, {
        vin: (fd.get('vin') as string | null) ?? null,
        clientName: (fd.get('client_name') as string | null) ?? '',
        clientPhone: (fd.get('client_phone') as string | null) ?? null,
        notes: (fd.get('notes') as string | null) ?? null,
      })
      if ('error' in res) {
        toastError(res.error)
        return
      }
      toast.success('Datos actualizados')
      setEditing(false)
      router.refresh()
    })
  }

  return (
    <section aria-label="Datos de la unidad" className="card p-5">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="m-0 text-sm font-semibold text-(--color-ink)">Datos</h2>
        {canWrite && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="btn btn-ghost btn-sm ml-auto"
          >
            <Pencil size={14} /> Editar
          </button>
        )}
      </div>

      <div className="divide-y divide-(--color-line)">
        <Row label="VIN" value={vin} />
        <Row label="Cliente" value={clientName} />
        <Row label="Celular del cliente" value={clientPhone} />
        {notes && (
          <div className="py-1.5 text-sm">
            <span className="text-(--color-ink-faint)">Notas</span>
            <p className="mt-1 whitespace-pre-wrap">{notes}</p>
          </div>
        )}
      </div>

      {canWrite && (
        <Modal
          open={editing}
          onClose={() => setEditing(false)}
          title="Datos de la unidad"
        >
          <form action={submit} className="space-y-3">
            <Field
              label="VIN"
              hint={phaseLockHintFor(
                phaseLock,
                'unit.vin',
                Boolean(vin?.trim()),
              )}
            >
              <input name="vin" defaultValue={vin ?? ''} className="input" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Cliente">
                <input
                  name="client_name"
                  defaultValue={clientName}
                  required
                  maxLength={200}
                  className="input"
                />
              </Field>
              <Field label="Celular del cliente">
                <input
                  name="client_phone"
                  defaultValue={clientPhone ?? ''}
                  className="input"
                />
              </Field>
            </div>
            <Field label="Notas">
              <textarea
                name="notes"
                rows={2}
                defaultValue={notes ?? ''}
                className="input"
              />
            </Field>
            <div className="flex gap-2 border-t border-(--color-line) pt-3">
              <button
                type="submit"
                disabled={pending}
                className="btn btn-copper btn-sm"
              >
                {pending && <Loader2 size={14} className="animate-spin" />}{' '}
                Guardar
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  )
}
