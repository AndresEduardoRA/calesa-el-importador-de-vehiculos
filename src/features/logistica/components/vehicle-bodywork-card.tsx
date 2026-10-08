'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Pencil, Phone, Wrench } from 'lucide-react'
import { fmtDate } from '@/lib/dates'
import {
  bodyworkBudgetState,
  bodyworkConversionNotice,
  bodyworkUnconvertedNotice,
  fmtBodyworkMoney,
  fmtPaidPct,
  type BodyworkShop,
  type VehicleBodyworkStatus,
} from '../lib/bodywork'
import type { SaveBodyworkResult } from '../actions/vehicle-bodywork-actions'
import { VehicleBodyworkFormModal } from './vehicle-bodywork-form-modal'

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-(--color-ink-faint)">{label}</span>
      <span className="min-w-0 text-right font-medium">{children}</span>
    </div>
  )
}

export interface VehicleBodyworkCardProps {
  /** `null` = la RPC no devolvió el vehículo (sin acceso o en la papelera): la página no monta la tarjeta. */
  status: VehicleBodyworkStatus
  /** Los talleres del selector; `null` sin `logistics.bodywork.write`. */
  shopOptions: readonly BodyworkShop[] | null
  /** `logistics.bodywork.write`: sin ella no hay «Editar». */
  canWrite: boolean
  /** Admin y dueño administran Contactos: a ellos el «cargalo en Contactos» les va con enlace. */
  canEditContacts: boolean
  /** Ya atada al vehículo por la página. */
  onSave: (fd: FormData) => Promise<SaveBodyworkResult>
}

/**
 * La tarjeta «Chapería» de `/logistica/vehiculo/[id]` (paso 2 de «chapería, llegadas y
 * vencimientos», docs/DECISIONES.md 2026-10-08). Muestra el presupuesto y su moneda, el chapista
 * con su teléfono (leído de Contactos, no copiado), lo pagado —SÓLO a quien lee los pagos del
 * vehículo: `status.amounts` llega `null` a los demás— y la llegada al chapista, que se carga en la
 * tarjeta «Transporte». El umbral todavía no existe (paso 3): la barra muestra sólo lo pagado.
 *
 * Lo que cuenta como pagado lo decide la base (`_vehicle_bodywork_truth`): pagos marcados
 * «chapería», confirmados, sin devolución y vivos; los de la otra moneda convertidos con el dólar
 * paralelo de la app. La tarjeta sólo lo dice, y avisa cuando hubo conversión o cuando un pago no
 * cuenta porque no hay tipo de cambio.
 */
export function VehicleBodyworkCard({
  status,
  shopOptions,
  canWrite,
  canEditContacts,
  onSave,
}: VehicleBodyworkCardProps) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const state = bodyworkBudgetState(status)
  const currency = status.budgetCurrency ?? 'USD'
  const amounts = status.amounts
  const conversion =
    amounts && status.budgetCurrency
      ? bodyworkConversionNotice(amounts, status.budgetCurrency)
      : null
  const unconverted =
    amounts && status.budgetCurrency
      ? bodyworkUnconvertedNotice(amounts, status.budgetCurrency)
      : null

  function reload() {
    setEditing(false)
    router.refresh()
  }

  return (
    <div className="card p-5" data-testid="bodywork-card">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <Wrench size={16} className="text-(--color-copper-ink)" />
          Chapería
        </h3>
        {canWrite && shopOptions && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="btn btn-ghost btn-sm"
          >
            <Pencil size={14} /> Editar
          </button>
        )}
      </div>

      <div className="divide-y divide-(--color-line)">
        <Row label="Presupuesto">
          {state === 'sin-presupuesto' ? (
            <span className="font-normal text-(--color-ink-faint)">
              Sin presupuesto
            </span>
          ) : state === 'sin-chaperia' ? (
            <span className="font-normal text-(--color-ink-faint)">
              Sin chapería (presupuesto 0)
            </span>
          ) : (
            <>
              {fmtBodyworkMoney(status.budgetAmount, currency)}{' '}
              <span className="text-xs font-normal text-(--color-ink-faint)">
                {currency}
              </span>
            </>
          )}
        </Row>

        <Row label="Chapista">
          {status.shop ? (
            <span className="flex flex-col items-end">
              <span>{status.shop.name}</span>
              {status.shop.phone ? (
                <a
                  href={`tel:${status.shop.phone.replace(/[^\d+]/g, '')}`}
                  className="flex items-center gap-1 text-xs font-normal text-(--color-copper-ink) underline-offset-2 hover:underline"
                >
                  <Phone size={12} /> {status.shop.phone}
                </a>
              ) : (
                <span className="text-xs font-normal text-(--color-ink-faint)">
                  Sin teléfono
                  {canEditContacts && (
                    <>
                      {' · '}
                      <Link
                        href="/configuracion/contactos"
                        className="text-(--color-copper-ink) underline-offset-2 hover:underline"
                      >
                        cargalo en Contactos
                      </Link>
                    </>
                  )}
                </span>
              )}
            </span>
          ) : (
            <span className="font-normal text-(--color-ink-faint)">
              Sin chapista
            </span>
          )}
        </Row>

        {state === 'presupuesto' && amounts?.paidPct != null && (
          <div className="space-y-1.5 py-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">
                Pagado {fmtPaidPct(amounts.paidPct)}
              </span>
              <span className="tabular text-xs text-(--color-ink-faint)">
                {fmtBodyworkMoney(amounts.paid, currency)} de{' '}
                {fmtBodyworkMoney(status.budgetAmount, currency)}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Chapería pagada"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.floor(amounts.paidPct))}
              className="h-2 overflow-hidden rounded-full bg-(--color-line)"
            >
              <div
                className="h-full rounded-full bg-(--color-pine)"
                style={{ width: `${Math.min(100, amounts.paidPct)}%` }}
              />
            </div>
          </div>
        )}
        {state === 'presupuesto' && !amounts && (
          <p className="py-2 text-xs text-(--color-ink-faint)">
            Lo pagado lo ven quienes leen los pagos del cliente.
          </p>
        )}
        {(conversion || unconverted) && (
          <div className="space-y-1 py-2 text-xs text-(--color-ink-soft)">
            {conversion && <p className="m-0">{conversion}</p>}
            {unconverted && (
              <p className="m-0 text-(--color-rust-ink)">{unconverted}</p>
            )}
          </div>
        )}

        <Row label="Llegada al chapista">
          {status.workshopArrivedAt ? (
            fmtDate(status.workshopArrivedAt)
          ) : (
            <span className="font-normal text-(--color-ink-faint)">
              — <span className="text-xs">(se carga en Transporte)</span>
            </span>
          )}
        </Row>

        {status.notes && (
          <div className="py-1.5 text-sm">
            <span className="text-(--color-ink-faint)">Notas</span>
            <p className="mt-1 whitespace-pre-wrap">{status.notes}</p>
          </div>
        )}
      </div>

      {canWrite && shopOptions && (
        <VehicleBodyworkFormModal
          open={editing}
          onClose={() => setEditing(false)}
          onReload={reload}
          status={status}
          shopOptions={shopOptions}
          action={onSave}
        />
      )}
    </div>
  )
}
