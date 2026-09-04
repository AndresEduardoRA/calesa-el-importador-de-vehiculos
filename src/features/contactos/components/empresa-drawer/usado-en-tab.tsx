'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { EmpresaUsageResult } from '@/features/contactos/actions/empresa-actions'
import type { ContactCompanyUsage } from '@/features/contactos/queries/empresas'

const ROWS: {
  key: keyof ContactCompanyUsage
  label: string
  column: string
}[] = [
  {
    key: 'customsDeclarations',
    label: 'Declaraciones de aduana',
    column: 'customs_declarations.broker_company_id',
  },
  {
    key: 'shipments',
    label: 'Embarques',
    column: 'shipments.carrier_company_id',
  },
  {
    key: 'vehicleExpenses',
    label: 'Gastos externos de vehículos',
    column: 'vehicle_expenses.contact_company_id',
  },
  {
    key: 'contactPeople',
    label: 'Personas de contacto',
    column: 'contact_people.company_id',
  },
]

export function UsadoEnTab({
  companyId,
  onFetchUsage,
}: {
  companyId: string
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

  if (error) {
    return <p className="pt-4 text-sm text-(--color-rust)">{error}</p>
  }

  if (!usage) {
    return (
      <div className="flex items-center gap-2 pt-4 text-sm text-(--color-ink-faint)">
        <Loader2 size={14} className="animate-spin" /> Cargando…
      </div>
    )
  }

  return (
    <div className="space-y-2 pt-4">
      <p className="text-[13px] text-(--color-ink-soft)">
        Declaraciones, embarques y gastos quedan sin este contacto (no se
        borran); las personas de contacto sí se eliminan junto con la empresa.
      </p>
      <div className="overflow-hidden rounded-lg border border-(--color-line)">
        {ROWS.map((row, i) => {
          const count = usage[row.key]
          return (
            <div
              key={row.key}
              className={`flex items-center justify-between gap-3 px-3 py-2.5 ${
                i > 0 ? 'border-t border-(--color-line)' : ''
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">{row.label}</p>
                <p className="truncate font-mono text-[11px] text-(--color-ink-faint)">
                  {row.column}
                </p>
              </div>
              <span
                className={`shrink-0 font-mono text-lg ${
                  count > 0 ? 'text-(--color-ink)' : 'text-(--color-ink-faint)'
                }`}
              >
                {count}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
