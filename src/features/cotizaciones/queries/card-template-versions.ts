import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, ImportSource } from '@/types/database'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import { CHINA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/china'
import { USA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/usa'
import { OFFICE_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/office'

/**
 * Resuelve y escribe `card_template_version_id` (docs/plantillas-cotizacion.md
 * §6.3, §10 etapas 4-5).
 *
 * A diferencia del resto de `queries/` (marcado `import 'server-only'`), este
 * archivo NO lo está: la definición hace falta tanto en páginas servidor
 * (`/compartir/[quoteId]`) como en componentes cliente que ya traen su
 * `QuoteDetail` con un fetch propio (`quote-item-actions-panel.tsx` y
 * hermanos, vía `useResolvedCardTemplate`). Por eso las dos funciones reciben
 * el cliente de Supabase en vez de crearlo — mismo criterio que
 * `chat/lib/hydrate-messages.ts`. Ninguna importa `@/lib/supabase/server` ni
 * `next/headers`, así que el archivo es seguro de bundlear para el browser.
 */

const CARD_VARIABLES_BY_SOURCE: Record<ImportSource, readonly string[]> = {
  china: Object.keys(CHINA_CARD_VARIABLES),
  usa: Object.keys(USA_CARD_VARIABLES),
  office: Object.keys(OFFICE_CARD_VARIABLES),
}

interface CardTemplateRow {
  definition: unknown
  import_source: string
}

/**
 * La definición de plantilla que le corresponde a ESTA cotización — nunca la
 * publicada de hoy — o `null` si hay que caer al componente legado.
 *
 * Fallback en lectura (§6.3): `card_template_version_id` nulo resuelve a la
 * v1 semilla del origen (nunca a la publicada vigente: así una cotización
 * vieja no cambia de aspecto el día que se publique una v2). Un id no nulo se
 * busca por `id` sin filtrar `status`, a propósito — la versión con la que se
 * emitió una cotización archivada sigue siendo ESA, exactamente como
 * `getFormulaVersionById` con la fórmula.
 *
 * Nunca lanza. Cualquier fallo (tabla vacía/inalcanzable, fila ausente, otro
 * origen, definición que no valida) se loguea con `console.error` — ruidoso a
 * propósito, ver §10 — y devuelve `null`: el llamante cae al componente
 * legado, que sigue vivo hasta la etapa 6.
 */
export async function resolveCardTemplate(
  supabase: SupabaseClient<Database>,
  quote: { import_source: string; card_template_version_id: string | null },
): Promise<QuoteCardDefinition | null> {
  const source = quote.import_source as ImportSource
  const allowedVariables = CARD_VARIABLES_BY_SOURCE[source]
  if (!allowedVariables) {
    console.error(
      `resolveCardTemplate: origen desconocido "${quote.import_source}", cae al componente legado`,
    )
    return null
  }

  const query = quote.card_template_version_id
    ? supabase
        .from('quote_card_template_versions')
        .select('definition, import_source')
        .eq('id', quote.card_template_version_id)
        .maybeSingle<CardTemplateRow>()
    : supabase
        .from('quote_card_template_versions')
        .select('definition, import_source')
        .eq('import_source', source)
        .eq('version', 1)
        .maybeSingle<CardTemplateRow>()

  const { data, error } = await query

  if (error) {
    console.error(
      'resolveCardTemplate: no se pudo leer quote_card_template_versions, cae al componente legado —',
      error.message,
    )
    return null
  }
  if (!data) {
    console.error(
      `resolveCardTemplate: no existe la plantilla ${quote.card_template_version_id ?? `v1 de ${source}`}, cae al componente legado`,
    )
    return null
  }
  if (data.import_source !== source) {
    console.error(
      `resolveCardTemplate: la plantilla ${quote.card_template_version_id} es de "${data.import_source}", se esperaba "${source}" — cae al componente legado`,
    )
    return null
  }

  const definition = data.definition as QuoteCardDefinition
  const { errors } = validateCardDefinition(
    definition,
    allowedVariables,
    source,
  )
  if (errors.length > 0) {
    console.error(
      'resolveCardTemplate: la definición no valida, cae al componente legado —',
      errors,
    )
    return null
  }

  return definition
}

/**
 * El id de la versión PUBLICADA de un origen, para que las seis actions de
 * guardado (§10 etapa 5) lo escriban en `quotes.card_template_version_id` al
 * crear o editar. `null` si no hay una (tabla vacía/inalcanzable): guardar la
 * plantilla nunca puede tumbar el guardado de la cotización, así que esto no
 * lanza — una cotización con `card_template_version_id: null` la sigue
 * resolviendo `resolveCardTemplate` a la v1.
 */
export async function getPublishedCardTemplateVersionId(
  supabase: SupabaseClient<Database>,
  source: ImportSource,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('quote_card_template_versions')
    .select('id')
    .eq('import_source', source)
    .eq('status', 'published')
    .maybeSingle<{ id: string }>()

  if (error) {
    console.error(
      'getPublishedCardTemplateVersionId: no se pudo leer la plantilla publicada —',
      error.message,
    )
    return null
  }
  return data?.id ?? null
}
