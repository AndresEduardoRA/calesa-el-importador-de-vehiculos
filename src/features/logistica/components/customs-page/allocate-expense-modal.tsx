'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { boliviaToday, parseDateOnly, serializeDateOnly } from '@/lib/dates'
import {
  allocateCustomsExpense,
  registerCustomsTaxPayment,
} from '../../actions/customs-actions'
import { removeDocumentObject } from '../../queries/common-document-upload.client'
import { uploadCustomsTaxReceipt } from '../../queries/customs-documents.client'
import { CUSTOMS_TAXES_PURPOSE } from '@/features/configuracion/lib/catalog-purpose'
import type { EntityVehicleRow } from '../../types'
import type { ExpenseCategory } from '@/types/database'

/**
 * Imputa un gasto de nacionalización entre los vehículos de la declaración, en
 * dos modos.
 *
 * - `gasto` — el de siempre: cualquier categoría (despachante, almacenaje…),
 *   sin comprobante.
 * - `tributos` — «Registrar pago» (fase G8): la categoría queda
 *   fijada en «Tributos aduaneros» y se puede adjuntar el comprobante. Es lo
 *   que hace que la columna «Plazo de tributos» pase a decir `Pagado el
 *   <fecha>`, porque ese estado se **deriva** de estos gastos.
 *
 * **Un modal y no dos**: los dos modos comparten el 90% del formulario —el
 * reparto por vehículo, la validación de suma vs. total, el tipo de cambio— y
 * duplicarlo para cambiar dos campos era exactamente la clase de copia que
 * este módulo ya pagó una vez con `previewCustomsTransition`.
 *
 * Deliberadamente NO es `ProrateFreightModal` con el nombre cambiado: un flete
 * se reparte razonablemente en partes iguales por defecto, pero GA/IVA/ICE se
 * calculan por vehículo según CIF, cilindrada y antigüedad — repartir en
 * partes iguales acá es el default INCORRECTO, así que no ofrece ese botón.
 */
export function AllocateExpenseModal({
  open,
  onClose,
  mode,
  declarationId,
  declarationDuiNumber,
  vehicles,
  expenseCategories,
  contactCompanies,
  defaultContactCompanyId,
  canWriteDocuments,
}: {
  open: boolean
  onClose: () => void
  mode: 'tributos' | 'gasto'
  declarationId: string
  declarationDuiNumber: string | null
  vehicles: EntityVehicleRow[]
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
  /** Preselecciona el despachante de la declaración, si tiene uno asignado —
   *  sigue siendo editable (el pago de tributos en sí a veces va a la
   *  Aduana, no al despachante). */
  defaultContactCompanyId: string | null
  /** El comprobante es un `vehicle_documents`, así que pide su propio permiso
   *  (`logistics.document.write`), distinto del del gasto. Sin él el campo no
   *  se ofrece: el pago se registra igual, sin archivo. */
  canWriteDocuments: boolean
}) {
  const router = useRouter()
  const isTributos = mode === 'tributos'
  const [totalAmount, setTotalAmount] = useState('')
  const [currency, setCurrency] = useState<'usd' | 'bob'>('usd')
  const [exchangeRate, setExchangeRate] = useState('')
  const [expenseDate, setExpenseDate] = useState<Date | null>(() =>
    parseDateOnly(boliviaToday()),
  )
  // H13: la categoría de tributos es la marcada «Se usa como» en su catálogo,
  // no un id fijo. Sin ninguna marcada no hay con qué registrar el pago.
  const taxCategory = expenseCategories.find(
    (c) => c.purpose_key === CUSTOMS_TAXES_PURPOSE,
  )
  const [expenseCategoryId, setExpenseCategoryId] = useState(
    isTributos ? (taxCategory?.id ?? '') : (expenseCategories[0]?.id ?? ''),
  )
  const [contactCompanyId, setContactCompanyId] = useState(
    defaultContactCompanyId ?? '',
  )
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  // Commit diferido (capa 1 de las cuatro de CLAUDE.md): el File vive acá y no
  // toca el bucket hasta confirmar, así que cancelar no deja nada.
  const [receipt, setReceipt] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sum = Object.values(amounts).reduce((a, v) => a + (Number(v) || 0), 0)
  const total = Number(totalAmount) || 0
  const matches = total > 0 && Math.abs(sum - total) < 0.01
  // El nombre sale SIEMPRE del catálogo, nunca escrito acá: `name` es editable
  // desde configuración —por eso la categoría se referencia por id— y un
  // literal de respaldo mentiría justo después de un renombre, que es el único
  // momento en que alguien miraría este texto (G11). Si el id no está en el
  // catálogo la fila lo dice, en vez de inventar una etiqueta.
  const categoryName = taxCategory?.name

  async function submit() {
    setError(null)
    if (!expenseCategoryId) {
      setError('La categoría es obligatoria.')
      return
    }
    if (!contactCompanyId) {
      setError('El proveedor es obligatorio.')
      return
    }
    if (currency === 'bob' && !(Number(exchangeRate) > 0)) {
      setError('El tipo de cambio aplicado es obligatorio en BOB.')
      return
    }
    if (!matches) {
      setError('La suma de los montos no coincide con el total.')
      return
    }

    setSaving(true)
    const rows = vehicles.map((v) => ({
      vehicleId: v.vehicleId,
      amount: Number(amounts[v.vehicleId] ?? 0),
    }))
    const fields = {
      expenseCategoryId,
      contactCompanyId,
      currency,
      exchangeRateApplied: currency === 'bob' ? Number(exchangeRate) : null,
      expenseDate: expenseDate
        ? serializeDateOnly(expenseDate)
        : boliviaToday(),
      targetTotal: total,
    }

    if (!isTributos) {
      const res = await allocateCustomsExpense(
        declarationId,
        declarationDuiNumber,
        fields,
        rows,
      )
      setSaving(false)
      if (res.error) {
        setError(res.error)
        return
      }
      toast.success(`Gasto registrado en ${rows.length} vehículo(s)`)
      router.refresh()
      onClose()
      return
    }

    // El objeto se sube primero porque el `bodySizeLimit` de las server
    // actions es 2 MB; las dos filas las escribe la action, que es donde se
    // las puede ordenar y deshacer.
    let receiptPath: string | null = null
    if (receipt) {
      const uploaded = await uploadCustomsTaxReceipt({
        declarationId,
        file: receipt,
      })
      if (uploaded.error != null || uploaded.path == null) {
        setSaving(false)
        setError(uploaded.error ?? 'No se pudo subir el comprobante.')
        return
      }
      receiptPath = uploaded.path
    }

    const res = await registerCustomsTaxPayment(
      declarationId,
      declarationDuiNumber,
      fields,
      rows,
      receiptPath,
      receipt
        ? {
            name: receipt.name,
            mimeType: receipt.type || null,
            size: receipt.size,
          }
        : null,
    )
    setSaving(false)
    if (res.error) {
      // Capa 2: la fila no se creó, así que el objeto no debe quedar huérfano.
      if (res.orphanPath) {
        await removeDocumentObject(res.orphanPath)
      }
      setError(res.error)
      return
    }
    toast.success(
      receiptPath
        ? `Pago de tributos registrado en ${rows.length} vehículo(s), con comprobante`
        : `Pago de tributos registrado en ${rows.length} vehículo(s)`,
    )
    router.refresh()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isTributos ? 'Registrar pago de tributos' : 'Cargar gasto'}
    >
      <div className="space-y-3">
        <p className="text-sm text-(--color-ink-soft)">
          {isTributos
            ? 'Cargá lo que se pagó por cada vehículo. GA, IVA e ICE se calculan por vehículo (CIF, cilindrada, antigüedad), así que no se reparten en partes iguales. La declaración cuenta como pagada cuando todos sus vehículos tienen su tributo cargado.'
            : 'Cargá el monto por vehículo según corresponda repartirlo — GA, IVA e ICE se calculan por vehículo (CIF, cilindrada, antigüedad), no se reparten en partes iguales.'}
        </p>

        {isTributos ? (
          <Field label="Categoría">
            <p className="input flex items-center text-(--color-ink-soft)">
              {categoryName ?? 'Ninguna categoría se usa como tributos'}
            </p>
            {categoryName == null && (
              <span className="mt-1 block text-[11.5px] text-(--color-rust-ink)">
                Marcá cuál es en Configuración → Flujos → Categorías de gasto
                («Se usa como»). Hasta entonces el pago no se puede registrar.
              </span>
            )}
          </Field>
        ) : (
          <Field label="Categoría *">
            <select
              value={expenseCategoryId}
              onChange={(e) => setExpenseCategoryId(e.target.value)}
              className="select"
            >
              <option value="" disabled>
                Elegir categoría…
              </option>
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Proveedor *">
          <select
            value={contactCompanyId}
            onChange={(e) => setContactCompanyId(e.target.value)}
            className="select"
          >
            <option value="" disabled>
              Elegir proveedor…
            </option>
            {contactCompanies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Moneda *">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'usd' | 'bob')}
              className="select"
            >
              <option value="usd">USD</option>
              <option value="bob">BOB</option>
            </select>
          </Field>
          <Field label="Monto total *">
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              className="input"
            />
          </Field>
          <Field label={isTributos ? 'Fecha de pago' : 'Fecha'}>
            <DateTimePicker
              mode="date"
              value={expenseDate}
              onChange={setExpenseDate}
            />
          </Field>
        </div>

        {currency === 'bob' && (
          <Field label="Tipo de cambio aplicado *">
            <input
              type="number"
              step="0.0001"
              min="0.0001"
              value={exchangeRate}
              onChange={(e) => setExchangeRate(e.target.value)}
              className="input"
            />
          </Field>
        )}

        {isTributos &&
          (canWriteDocuments ? (
            <Field label="Comprobante (opcional)">
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif"
                onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
                className="input"
              />
              <p className="mt-1 text-xs text-(--color-ink-faint)">
                Se adjunta a los {vehicles.length} vehículo(s) como «Comprobante
                de pago de tributos aduaneros». Sin comprobante el pago se
                registra igual: lo que corre el plazo es el monto.
              </p>
            </Field>
          ) : (
            <p className="text-xs text-(--color-ink-faint)">
              No tenés permiso para subir documentos, así que el comprobante
              queda para después. El pago se registra igual.
            </p>
          ))}

        {vehicles.length > 0 && (
          <div className="max-h-64 space-y-1.5 overflow-y-auto rounded border border-(--color-line) p-2">
            {vehicles.map((v) => (
              <div
                key={v.vehicleId}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span className="min-w-0 truncate">
                  {v.name}{' '}
                  <span className="text-(--color-ink-faint)">
                    · lote {v.lot}
                  </span>
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={amounts[v.vehicleId] ?? ''}
                  onChange={(e) =>
                    setAmounts((prev) => ({
                      ...prev,
                      [v.vehicleId]: e.target.value,
                    }))
                  }
                  className="input w-28 text-right"
                />
              </div>
            ))}
          </div>
        )}

        <div className="flex items-baseline justify-between text-sm">
          <span className="text-(--color-ink-faint)">Suma / total</span>
          <span
            className={`tabular font-semibold ${matches ? 'text-(--color-pine-ink)' : 'text-(--color-rust-ink)'}`}
          >
            {sum.toFixed(2)} / {total.toFixed(2)} {currency.toUpperCase()}
          </span>
        </div>

        {error && <p className="text-sm text-(--color-rust-ink)">{error}</p>}

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="button"
            onClick={submit}
            disabled={saving || !matches || (isTributos && taxCategory == null)}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {isTributos ? 'Registrar pago' : 'Registrar gastos'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  )
}
