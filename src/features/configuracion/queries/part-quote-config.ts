import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { isLocalRounding } from '@/features/repuestos/quote/lib/quote-snapshot'
import {
  isPartCurrency,
  type BoxRate,
  type BoxSize,
  type LogisticsBracket,
  type PartQuoteConfig,
  type QuoteSettingsVersion,
} from '@/features/configuracion/lib/part-quote-config'

/** Cuántas versiones de la configuración se listan en el historial de la sección. */
const HISTORY_LIMIT = 10

/**
 * ¿Puede configurar el cotizador de repuestos? La clave `parts.quote_config.write`
 * (docs/repuestos-y-flujos.md §5.1, §5.3), de la puerta única de permisos
 * (`getEffectivePermissions()`, ya intersectada con la perspectiva). Es lo que
 * decide si `/configuracion/cotizacion` dibuja la sección «Repuestos»: lo que lee
 * está protegido por esa misma clave en la base, así que quien no la tiene no
 * recibiría más que tablas vacías.
 */
export async function canConfigPartQuote(): Promise<boolean> {
  const can = await getEffectivePermissions()
  return can.has('parts.quote_config.write')
}

/**
 * Candado de afuera de las actions de la sección: falla rápido y en castellano. El
 * de adentro es la RLS de las tres tablas (`parts.quote_config.write` otra vez).
 */
export async function denyUnlessCanConfigPartQuote(): Promise<string | null> {
  return (await canConfigPartQuote())
    ? null
    : 'No tenés permiso para configurar el cotizador de repuestos.'
}

/**
 * Todo lo que dibuja la sección «Repuestos» de `/configuracion/cotizacion`: la
 * versión vigente de los factores (la última fila de `part_quote_settings`) y las
 * anteriores, los tramos, las cajas, los tamaños de caja estándar y los tipos
 * de pieza para elegir.
 *
 * Los tramos salen por moneda y límite, las cajas por tipo y moneda. Son tablas
 * chicas (una decena de tramos, un puñado de tipos): se leen enteras.
 */
export async function getPartQuoteConfig(): Promise<PartQuoteConfig> {
  const supabase = await createClient()

  const [
    { data: settings },
    { data: brackets },
    { data: boxes },
    { data: sizes },
    { data: types },
  ] = await Promise.all([
    supabase
      .from('part_quote_settings')
      .select(
        'id, import_factor, local_surcharge, local_rounding, created_at, created_by',
      )
      .order('id', { ascending: false })
      .limit(HISTORY_LIMIT),
    supabase
      .from('part_logistics_brackets')
      .select('id, min_cost, max_cost, amount, currency, is_active')
      .order('currency')
      .order('min_cost')
      .order('id'),
    supabase
      .from('part_type_box_rates')
      .select('id, part_type_id, amount, currency')
      .order('currency')
      .order('id'),
    supabase
      .from('part_box_sizes')
      .select('id, amount, currency, is_active')
      .order('currency')
      .order('amount')
      .order('id'),
    supabase
      .from('part_types')
      .select('id, name, is_active')
      .order('sort_order')
      .order('name'),
  ])

  // Quién cargó cada versión: un lote acotado a las filas de esta lista.
  const authorIds = [
    ...new Set(
      (settings ?? []).flatMap((s) => (s.created_by ? [s.created_by] : [])),
    ),
  ]
  const { data: profiles } = authorIds.length
    ? await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', authorIds)
    : { data: [] }
  const names = new Map((profiles ?? []).map((p) => [p.id, p.full_name]))

  const history: QuoteSettingsVersion[] = (settings ?? []).map((s) => ({
    id: s.id,
    importFactor: Number(s.import_factor),
    localSurcharge: Number(s.local_surcharge),
    localRounding: isLocalRounding(s.local_rounding)
      ? s.local_rounding
      : 'none',
    createdAt: s.created_at,
    createdByName: s.created_by ? (names.get(s.created_by) ?? null) : null,
  }))

  const partTypes = (types ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    isActive: t.is_active,
  }))
  const typeName = new Map(partTypes.map((t) => [t.id, t.name]))

  const bracketRows: LogisticsBracket[] = (brackets ?? []).flatMap((b) =>
    isPartCurrency(b.currency)
      ? [
          {
            id: b.id,
            minCost: Number(b.min_cost),
            maxCost: Number(b.max_cost),
            amount: Number(b.amount),
            currency: b.currency,
            isActive: b.is_active,
          },
        ]
      : [],
  )

  const boxRows: BoxRate[] = (boxes ?? [])
    .flatMap((b) =>
      isPartCurrency(b.currency)
        ? [
            {
              id: b.id,
              partTypeId: b.part_type_id,
              partTypeName: typeName.get(b.part_type_id) ?? 'Tipo desconocido',
              amount: Number(b.amount),
              currency: b.currency,
            },
          ]
        : [],
    )
    .sort(
      (a, b) =>
        a.partTypeName.localeCompare(b.partTypeName, 'es') ||
        a.currency.localeCompare(b.currency),
    )

  const sizeRows: BoxSize[] = (sizes ?? []).flatMap((z) =>
    isPartCurrency(z.currency)
      ? [
          {
            id: z.id,
            amount: Number(z.amount),
            currency: z.currency,
            isActive: z.is_active,
          },
        ]
      : [],
  )

  return {
    current: history[0] ?? null,
    history,
    brackets: bracketRows,
    boxRates: boxRows,
    boxSizes: sizeRows,
    partTypes,
  }
}
