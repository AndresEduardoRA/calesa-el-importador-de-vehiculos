'use client'

import { useCallback, useEffect, useRef } from 'react'
import { Search } from 'lucide-react'

const SEARCH_DEBOUNCE_MS = 350

/**
 * Buscador simple con debounce y estado 100% local (sin URL) — para listas
 * paginadas dentro de un drawer/tab, donde `FilterBar` (acoplado a
 * `useSearchParams`) no aplica.
 */
export function ListSearch({
  value,
  onChange,
  placeholder = 'Buscar…',
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timeout.current) {
        clearTimeout(timeout.current)
      }
    }
  }, [])

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.value
      if (timeout.current) {
        clearTimeout(timeout.current)
      }
      timeout.current = setTimeout(() => onChange(next), SEARCH_DEBOUNCE_MS)
    },
    [onChange],
  )

  return (
    <div className="relative">
      <Search
        size={15}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
      />
      <input
        defaultValue={value}
        placeholder={placeholder}
        onChange={handleChange}
        className="input h-9 pl-8 text-sm"
      />
    </div>
  )
}
