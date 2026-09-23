'use client'

import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { parseAsString, useQueryState } from 'nuqs'

/** Mismo respiro que la búsqueda de `FilterShell`: escribir no dispara una
 *  consulta por tecla. */
const DEBOUNCE_MS = 350

/**
 * La barra de búsqueda de «¿Dónde está?».
 *
 * Escribe `?q=` con **`shallow: false`**, que no es opcional: sin eso la
 * navegación no llega al servidor y el Server Component no vuelve a consultar
 * — el mismo error que documenta `useFilterParams`.
 *
 * No usa `FilterShell` a propósito: acá no hay filtros que combinar. Hay una
 * pregunta y una respuesta, y el prototipo la dibuja como una sola barra ancha
 * y enfocada. Montar el panel de filtros sugeriría que se puede acotar la
 * búsqueda por fase u otras agrupaciones, que es justo lo que esta pantalla
 * NO pide.
 */
export function WhereIsItSearch() {
  const [q, setQ] = useQueryState(
    'q',
    parseAsString.withOptions({
      history: 'replace',
      shallow: false,
      scroll: false,
      clearOnDefault: true,
    }),
  )
  // El input es local para que escribir sea instantáneo aunque la consulta
  // vaya con retraso; la URL es la fuente de verdad y se sincroniza al volver
  // (atrás/adelante, o un enlace pegado).
  const [text, setText] = useState(q ?? '')
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timeout.current) {
        clearTimeout(timeout.current)
      }
    }
  }, [])

  return (
    <div className="relative">
      <Search
        size={18}
        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-(--color-ink-faint)"
      />
      <input
        type="search"
        value={text}
        onChange={(e) => {
          const next = e.target.value
          setText(next)
          if (timeout.current) {
            clearTimeout(timeout.current)
          }
          timeout.current = setTimeout(() => {
            void setQ(next.trim() || null)
          }, DEBOUNCE_MS)
        }}
        placeholder="Lote, VIN o nombre…"
        aria-label="Buscar un vehículo por lote, VIN o nombre"
        className="input h-12 pl-11 text-[15px] shadow-theme-sm"
      />
    </div>
  )
}
