'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { resolveCardTemplate } from '@/features/cotizaciones/queries/card-template-versions'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

/**
 * `resolveCardTemplate` desde un componente cliente que ya tiene su
 * `QuoteDetail`/`QuoteWithLinks` (docs/plantillas-cotizacion.md §10, etapa 4).
 *
 * `undefined` = todavía no se resolvió (recién montado, o `quote` es `null`);
 * `null` = se resolvió y no se pudo (`resolveCardTemplate` ya lo logueó);
 * un valor = la definición a pasarle a `QuoteCard`. Mientras el resultado es
 * `undefined`/`null`, `resolveExportTemplate` cae al componente legado — que
 * es exactamente lo que se ve hoy, así que la ventana de carga (una sola
 * lectura de una tabla chica) no se nota.
 */
export function useResolvedCardTemplate(
  quote:
    | { import_source: string; card_template_version_id: string | null }
    | null
    | undefined,
): QuoteCardDefinition | null | undefined {
  const [definition, setDefinition] = useState<
    QuoteCardDefinition | null | undefined
  >(undefined)

  const source = quote?.import_source
  const versionId = quote?.card_template_version_id

  useEffect(() => {
    if (source == null) {
      return
    }
    let canceled = false
    const supabase = createClient()
    resolveCardTemplate(supabase, {
      import_source: source,
      card_template_version_id: versionId ?? null,
    }).then((resolved) => {
      if (!canceled) {
        setDefinition(resolved)
      }
    })
    return () => {
      canceled = true
    }
  }, [source, versionId])

  return source == null ? undefined : definition
}
