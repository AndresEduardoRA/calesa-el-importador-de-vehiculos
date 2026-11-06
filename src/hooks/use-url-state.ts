'use client'

import { useCallback, useMemo, useState } from 'react'
import { parseAsString, useQueryState } from 'nuqs'

/** Clave inerte: nuqs necesita un string, pero en modo local nunca se escribe. */
const UNUSED_KEY = '__url_state_unused__'

export interface UseUrlStateOptions {
  /**
   * `'push'` para lo que el usuario espera poder deshacer con Back (abrir un
   * drawer); `'replace'` para navegación interna del detalle (cambiar de tab).
   * Default: `'replace'`.
   */
  history?: 'push' | 'replace'
}

/**
 * Un valor de UI (tab activo, item abierto) guardado en la URL, para que al
 * volver a la pantalla se restaure donde estaba.
 *
 * A diferencia de `useFilterParams` — que gobierna los filtros de los listados
 * y **necesita** `shallow: false` para que los Server Components vuelvan a
 * consultar — aquí el contenido ya está en el cliente (viene por props o de un
 * fetch propio del drawer), así que `shallow: true`: se reescribe la URL sin
 * pagar una navegación al servidor.
 *
 * Con `key === null` cae a estado local. Es para los casos donde el mismo
 * componente se monta fuera de su pantalla (p. ej. el detalle de cotización
 * dentro del modal del cotizador), donde ensuciar la URL no tendría sentido.
 */
export function useUrlState(
  key: string | null,
  { history = 'replace' }: UseUrlStateOptions = {},
): [
  string | null,
  /** `options.history` pisa, por esta escritura, el de la creación del hook (p. ej. `replace` para soltar el valor). */
  (value: string | null, options?: UseUrlStateOptions) => void,
] {
  const parser = useMemo(
    () =>
      parseAsString.withOptions({
        history,
        shallow: true,
        scroll: false,
        clearOnDefault: true,
      }),
    [history],
  )

  // Los dos hooks se llaman siempre; `key` decide cuál manda.
  const [urlValue, setUrlValue] = useQueryState(key ?? UNUSED_KEY, parser)
  const [localValue, setLocalValue] = useState<string | null>(null)

  const setValue = useCallback(
    (value: string | null, options?: UseUrlStateOptions) => {
      if (key) {
        void setUrlValue(value, options ?? {})
      } else {
        setLocalValue(value)
      }
    },
    [key, setUrlValue],
  )

  return [key ? urlValue : localValue, setValue]
}
