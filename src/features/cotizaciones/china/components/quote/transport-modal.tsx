'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { fmtUsd } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import type { TransportRoute, TransportRate } from '@/types/database'

type PriceType = 'office' | 'client'
type RouteWithRates = TransportRoute & { rates: TransportRate[] }

export function ChinaTransportModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  onSelect: (price: number) => void
}) {
  const [priceType, setPriceType] = useState<PriceType>('client')
  const [loading, setLoading] = useState(false)
  const [route, setRoute] = useState<RouteWithRates | null>(null)

  // Al abrir, entra en estado de carga de inmediato (durante el render);
  // el efecto de abajo sólo dispara el fetch y aplica el resultado async.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setLoading(true)
      setRoute(null)
    }
  }

  const load = useCallback(() => {
    const supabase = createClient()
    supabase
      .from('transport_routes')
      .select('*, rates:transport_rates(*)')
      .eq('key', 'china')
      .eq('is_active', true)
      .order('sort_order', { referencedTable: 'transport_rates' })
      .maybeSingle<RouteWithRates>()
      .then(({ data }) => {
        setRoute(data)
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    if (open) {
      load()
    }
  }, [open, load])

  const rows = (route?.rates ?? []).filter((r) => r.is_active)

  const selectedLabel =
    priceType === 'office' ? 'Precio de transporte' : 'Para vendedores'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Precio de transporte (China)"
      size="sm"
    >
      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2
            size={20}
            className="animate-spin text-(--color-ink-faint)"
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-xs text-(--color-ink-soft)">Origen:</p>
            <div className="flex flex-wrap gap-1.5">
              {(route?.origins ?? []).map((loc) => (
                <span
                  key={loc}
                  className="rounded-full border border-(--color-line) bg-(--color-surface-2) px-2.5 py-0.5 text-xs text-(--color-ink-soft)"
                >
                  {loc}
                </span>
              ))}
            </div>
          </div>

          {/* Selector de tarifa */}
          <div>
            <p className="mb-1.5 text-xs text-(--color-ink-soft)">
              Tipo de tarifa:
            </p>

            <div
              className="inline-flex rounded-lg border border-(--color-line) bg-(--color-surface-2) p-1"
              role="group"
              aria-label="Tipo de tarifa"
            >
              <button
                type="button"
                onClick={() => setPriceType('office')}
                className={[
                  'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                  priceType === 'office'
                    ? 'bg-(--color-copper) text-white shadow-sm'
                    : 'text-(--color-ink-soft) hover:text-(--color-ink)',
                ].join(' ')}
              >
                Oficina
              </button>

              <button
                type="button"
                onClick={() => setPriceType('client')}
                className={[
                  'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                  priceType === 'client'
                    ? 'bg-(--color-copper) text-white shadow-sm'
                    : 'text-(--color-ink-soft) hover:text-(--color-ink)',
                ].join(' ')}
              >
                Cliente
              </button>
            </div>
          </div>

          <p className="text-xs text-(--color-ink-faint)">
            Haz clic en una fila para aplicar el {selectedLabel.toLowerCase()}.
          </p>

          <div className="overflow-hidden rounded-lg border border-(--color-line)">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                    Tipo de vehículo
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                    {selectedLabel}
                  </th>
                </tr>
              </thead>

              <tbody>
                {rows.map((row, i) => {
                  const price =
                    priceType === 'office' ? row.office_price : row.client_price
                  if (price === null) {
                    return null
                  }
                  return (
                    <tr
                      key={row.id}
                      onClick={() => {
                        onSelect(price)
                        onClose()
                      }}
                      className={[
                        i > 0 ? 'border-t border-(--color-line)' : '',
                        'cursor-pointer transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)',
                      ].join(' ')}
                    >
                      <td className="px-3 py-2.5">{row.category}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold">
                        {fmtUsd(price)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {route?.note && (
            <p className="text-xs text-(--color-ink-faint)">{route.note}</p>
          )}
        </div>
      )}
    </Modal>
  )
}
