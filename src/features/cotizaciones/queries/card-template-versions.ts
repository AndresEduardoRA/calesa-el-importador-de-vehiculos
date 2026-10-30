import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import {
  hasCardTemplate,
  type CardTemplateSource,
} from '@/features/cotizaciones/lib/card-templates/card-template-source'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import { CHINA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/china'
import { USA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/usa'
import { OFFICE_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/office'

/**
 * Resuelve y escribe `card_template_version_id` (docs/plantillas-cotizacion.md
 * §6.3, §10).
 *
 * A diferencia del resto de `queries/` (marcado `import 'server-only'`), este
 * archivo NO lo está: la definición hace falta tanto en páginas servidor
 * (`/compartir/[quoteId]`) como en componentes cliente que ya traen su
 * `QuoteDetail` con un fetch propio (`quote-item-actions-panel.tsx` y
 * hermanos, vía `useResolvedCardTemplate`/`usePublishedCardTemplate`). Por
 * eso las funciones reciben el cliente de Supabase en vez de crearlo — mismo
 * criterio que `chat/lib/hydrate-messages.ts`. Ninguna importa
 * `@/lib/supabase/server` ni `next/headers`, así que el archivo es seguro de
 * bundlear para el browser.
 */

const CARD_VARIABLES_BY_SOURCE: Record<CardTemplateSource, readonly string[]> =
  {
    china: Object.keys(CHINA_CARD_VARIABLES),
    usa: Object.keys(USA_CARD_VARIABLES),
    office: Object.keys(OFFICE_CARD_VARIABLES),
  }

interface CardTemplateRow {
  definition: unknown
  import_source: string
}

/**
 * Lee una fila de `quote_card_template_versions` y la valida contra el
 * catálogo de su origen. Nunca lanza: cualquier fallo (tabla inalcanzable,
 * fila ausente, otro origen, definición que no valida) se loguea con
 * `console.error` — ruidoso a propósito, para que un problema real no pase
 * desapercibido — y devuelve `null`. Desde la etapa 6 (docs/
 * plantillas-cotizacion.md §10) no hay componente legado al que caer: `null`
 * significa "no se pudo mostrar la tarjeta", visible como tal en quien llama
 * (§9.4 lo separa de "cambió el motor").
 */
async function fetchAndValidate(
  supabase: SupabaseClient<Database>,
  query: PromiseLike<{
    data: CardTemplateRow | null
    error: { message: string } | null
  }>,
  source: CardTemplateSource,
  label: string,
): Promise<QuoteCardDefinition | null> {
  const { data, error } = await query

  if (error) {
    console.error(
      `resolveCardTemplate: no se pudo leer quote_card_template_versions (${label}) —`,
      error.message,
    )
    return null
  }
  if (!data) {
    console.error(`resolveCardTemplate: no existe la plantilla ${label}`)
    return null
  }
  if (data.import_source !== source) {
    console.error(
      `resolveCardTemplate: la plantilla ${label} es de "${data.import_source}", se esperaba "${source}"`,
    )
    return null
  }

  const definition = data.definition as QuoteCardDefinition
  const { errors } = validateCardDefinition(
    definition,
    CARD_VARIABLES_BY_SOURCE[source],
    source,
  )
  if (errors.length > 0) {
    console.error(
      `resolveCardTemplate: la definición ${label} no valida —`,
      errors,
    )
    return null
  }

  return definition
}

/**
 * La definición de plantilla que le corresponde a ESTA cotización — nunca la
 * publicada de hoy — o `null` si no se pudo resolver (tabla inalcanzable,
 * definición corrupta): ver `fetchAndValidate`.
 *
 * Fallback en lectura (§6.3): `card_template_version_id` nulo resuelve a la
 * v1 semilla del origen (nunca a la publicada vigente: así una cotización
 * vieja no cambia de aspecto el día que se publique una v2). Un id no nulo se
 * busca por `id` sin filtrar `status`, a propósito — la versión con la que se
 * emitió una cotización archivada sigue siendo ESA, exactamente como
 * `getFormulaVersionById` con la fórmula.
 */
export async function resolveCardTemplate(
  supabase: SupabaseClient<Database>,
  quote: { import_source: string; card_template_version_id: string | null },
): Promise<QuoteCardDefinition | null> {
  // Compra directa USA todavía no tiene tarjeta (Parte B): `null` sin ruido,
  // igual que una plantilla que no carga. Un origen que no existe sí se loguea.
  if (quote.import_source === 'dealer') {
    return null
  }
  if (!hasCardTemplate(quote.import_source)) {
    console.error(
      `resolveCardTemplate: origen desconocido "${quote.import_source}"`,
    )
    return null
  }
  const source = quote.import_source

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

  return fetchAndValidate(
    supabase,
    query,
    source,
    quote.card_template_version_id ?? `v1 de ${source}`,
  )
}

/**
 * La definición PUBLICADA de un origen — para la vista previa del cotizador
 * mientras se arma una cotización que todavía no existe (no tiene
 * `card_template_version_id` propio: si se guarda ahora, va a nacer con
 * esta misma versión, la que escribe `getPublishedCardTemplateVersionId`).
 * `null` en los mismos casos que `resolveCardTemplate`.
 */
export async function resolvePublishedCardTemplate(
  supabase: SupabaseClient<Database>,
  source: CardTemplateSource,
): Promise<QuoteCardDefinition | null> {
  const query = supabase
    .from('quote_card_template_versions')
    .select('definition, import_source')
    .eq('import_source', source)
    .eq('status', 'published')
    .maybeSingle<CardTemplateRow>()

  return fetchAndValidate(supabase, query, source, `publicada de ${source}`)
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
  source: CardTemplateSource,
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
