'use client'

import { useEffect, useState } from 'react'
import {
  Calculator,
  ChevronRight,
  Loader2,
  Receipt,
  Route,
  Ship,
  ShoppingCart,
  Wrench,
} from 'lucide-react'
import type { EmpresaUsageResult } from '@/features/contactos/actions/empresa-actions'
import type { ContactCompanyUsage } from '@/features/contactos/queries/empresas'

/**
 * El conteo de `contactPeople` no se
 * muestra acá: ya es la cabecera del panel de Encargados, de al lado —
 * repetirlo sería el mismo número dos veces en la misma ficha.
 *
 * El ícono va neutro (`ink-faint`), no con el color de su categoría
 * de rubro relacionada: acá no identifican un rubro, son un acento decorativo
 * de fila — el dato real es el número.
 */
const ROWS: {
  key:
    | 'vehicleExpenses'
    | 'vehicleTransport'
    | 'partItems'
    | 'partPurchases'
    | 'partQuotes'
    | 'flowOffers'
  label: string
  icon: typeof Receipt
}[] = [
  { key: 'vehicleExpenses', label: 'Gastos de vehículos', icon: Receipt },
  { key: 'vehicleTransport', label: 'Transporte de vehículos', icon: Ship },
  { key: 'partItems', label: 'Repuestos', icon: Wrench },
  { key: 'partPurchases', label: 'Compras de repuestos', icon: ShoppingCart },
  { key: 'partQuotes', label: 'Cotizaciones de repuestos', icon: Calculator },
  {
    key: 'flowOffers',
    label: 'Flujos que la ofrecen como naviera',
    icon: Route,
  },
]

export function DondeAparecePanel({
  companyId,
  notes,
  onFetchUsage,
}: {
  companyId: string
  notes: string | null
  onFetchUsage: (companyId: string) => Promise<EmpresaUsageResult>
}) {
  const [usage, setUsage] = useState<ContactCompanyUsage | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let canceled = false
    onFetchUsage(companyId).then((res) => {
      if (canceled) {
        return
      }
      if (res.error) {
        setError(res.error)
        return
      }
      setUsage(res.usage ?? null)
    })
    return () => {
      canceled = true
    }
  }, [companyId, onFetchUsage])

  return (
    <div className="p-5">
      <p className="kicker mb-3">Dónde aparece</p>

      {error ? (
        <p className="text-sm text-(--color-rust)">{error}</p>
      ) : !usage ? (
        <div className="flex items-center gap-2 text-sm text-(--color-ink-faint)">
          <Loader2 size={14} className="animate-spin" /> Cargando…
        </div>
      ) : (
        <div className="space-y-2">
          {ROWS.map(({ key, label, icon: Icon }) => {
            const count = usage[key]
            return (
              <div
                key={key}
                className="flex items-center gap-2.5 rounded-lg border border-(--color-line) px-3 py-2.5"
              >
                <Icon size={16} className="shrink-0 text-(--color-ink-faint)" />
                <span className="flex-1 text-[13px] text-(--color-ink-soft)">
                  {label}
                </span>
                <span
                  className={`font-mono text-base font-semibold ${
                    count > 0
                      ? 'text-(--color-ink)'
                      : 'text-(--color-ink-faint)'
                  }`}
                >
                  {count}
                </span>
                {count > 0 && (
                  <ChevronRight
                    size={15}
                    className="text-(--color-ink-faint)"
                  />
                )}
              </div>
            )
          })}
        </div>
      )}

      {notes && (
        <div className="mt-3.5 border-t border-(--color-line) pt-3.5">
          <p className="kicker mb-1.5">Nota interna</p>
          <p className="text-[13px] leading-relaxed text-(--color-ink-soft)">
            {notes}
          </p>
        </div>
      )}
    </div>
  )
}
