'use client'

import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import {
  resolveSearch,
  type SearchResult,
} from '@/features/configuracion/lib/port-search'
import type { Port } from '@/types/database'

const DEBOUNCE_MS = 220

interface PortsSearchFieldProps {
  ports: readonly Port[]
  onResult: (result: SearchResult) => void
  hint: string
}

/**
 * Un solo campo, tres comportamientos (§5 del plan): coordenadas pegadas →
 * puerto conocido → lugar conocido → texto libre, en ese orden — lo resuelve
 * `resolveSearch`, acá sólo vive el debounce y el input. El resultado del
 * reconocimiento se dice en texto chico al lado, nunca en un toast
 * (especificación §2.b).
 */
export function PortsSearchField({
  ports,
  onResult,
  hint,
}: PortsSearchFieldProps) {
  const [value, setValue] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => {
      onResult(resolveSearch(value, ports))
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ports])

  return (
    <div className="space-y-1">
      <div className="relative">
        <Search
          size={14}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
        />
        <input
          className="input pl-8"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Puerto, ciudad, país… o pegá coordenadas: -20.2087, -70.1526"
        />
      </div>
      {hint && <p className="px-1 text-xs text-(--color-ink-faint)">{hint}</p>}
    </div>
  )
}
