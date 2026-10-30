'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  resolveCardTemplate,
  resolvePublishedCardTemplate,
} from '@/features/cotizaciones/queries/card-template-versions'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import type { CardTemplateSource } from '@/features/cotizaciones/lib/card-templates/card-template-source'

/**
 * `resolveCardTemplate` desde un componente cliente que ya tiene su
 * `QuoteDetail`/`QuoteWithLinks` (docs/plantillas-cotizacion.md §10).
 *
 * `undefined` = todavía no se resolvió (recién montado, o `quote` es `null`);
 * `null` = se resolvió y no se pudo (`resolveCardTemplate` ya lo logueó); un
 * valor = la definición a pasarle a `QuoteCard`. Mientras el resultado es
 * `undefined`/`null`, `resolveExportTemplate` muestra `CardTemplateUnavailable`
 * — no hay componente legado al que caer desde la etapa 6.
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

/**
 * `resolvePublishedCardTemplate` desde la vista previa "en vivo" del
 * cotizador (USA/China/Oficina): una cotización que todavía no se guardó no
 * tiene `card_template_version_id`, así que no hay nada que pasarle a
 * `useResolvedCardTemplate` — lo que se previsualiza es la versión con la
 * que nacería SI se guardara ahora, que es la publicada.
 *
 * Mismos estados que `useResolvedCardTemplate`: `undefined` mientras carga,
 * `null` si no se pudo.
 */
export function usePublishedCardTemplate(
  source: CardTemplateSource,
): QuoteCardDefinition | null | undefined {
  const [definition, setDefinition] = useState<
    QuoteCardDefinition | null | undefined
  >(undefined)

  useEffect(() => {
    let canceled = false
    const supabase = createClient()
    resolvePublishedCardTemplate(supabase, source).then((resolved) => {
      if (!canceled) {
        setDefinition(resolved)
      }
    })
    return () => {
      canceled = true
    }
  }, [source])

  return definition
}
