'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { DATE_RANGE_OPTIONS } from '@/features/actividad/lib/date-range'

/** Selector de rango de fecha (`?rango=`), default "Todo" (sin filtro). */
export function RangoSelect() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const value = params.get('rango') ?? ''

  function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = new URLSearchParams(params.toString())
    if (e.target.value) {
      next.set('rango', e.target.value)
    } else {
      next.delete('rango')
    }
    next.delete('page')
    router.push(`${pathname}?${next.toString()}`)
  }

  return (
    <select value={value} onChange={onChange} className="select h-11">
      <option value="">Todo</option>
      {DATE_RANGE_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
