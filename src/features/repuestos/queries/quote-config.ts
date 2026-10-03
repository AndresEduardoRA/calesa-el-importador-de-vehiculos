import 'server-only'

import { createClient } from '@/lib/supabase/server'
import {
  buildLiveSnapshot,
  type LiveBoxRate,
  type LiveBoxSize,
  type LiveBracket,
} from '../quote/lib/quote-config-snapshot'
import { isLocalRounding } from '../quote/lib/quote-snapshot'
import { PART_CURRENCIES, isPartCurrency } from '../lib/money'
import type { QuoteConfigForNew, SelectOption } from '../types'

/**
 * La configuración vigente del cotizador, lista para armar una cotización NUEVA: una foto
 * por moneda (`null` = esa moneda no tiene nada cargado). Se lee con `parts.quote.write`
 * (la base le abrió esas cinco tablas en B10) y es sólo la vista previa de la pantalla:
 * al guardar, `create_part_quote` arma la foto de verdad.
 *
 * Son tablas chicas (una decena de tramos, un puñado de tipos y tamaños): se leen enteras.
 */
export async function getQuoteConfigForNew(): Promise<QuoteConfigForNew> {
  const supabase = await createClient()

  const [
    { data: settings },
    { data: brackets },
    { data: rates },
    { data: sizes },
    { data: types },
  ] = await Promise.all([
    supabase
      .from('part_quote_settings')
      .select('id, import_factor, local_surcharge, local_rounding')
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('part_logistics_brackets')
      .select('min_cost, max_cost, amount, currency, is_active')
      .eq('is_active', true),
    supabase
      .from('part_type_box_rates')
      .select('part_type_id, amount, currency'),
    supabase
      .from('part_box_sizes')
      .select('amount, currency, is_active')
      .eq('is_active', true),
    supabase.from('part_types').select('id, name'),
  ])

  if (!settings) {
    return { configured: false, snapshots: {} }
  }

  const typeName = new Map((types ?? []).map((t) => [t.id, t.name]))

  const liveBrackets: LiveBracket[] = (brackets ?? []).flatMap((b) =>
    isPartCurrency(b.currency)
      ? [
          {
            minCost: Number(b.min_cost),
            maxCost: Number(b.max_cost),
            amount: Number(b.amount),
            currency: b.currency,
            isActive: b.is_active,
          },
        ]
      : [],
  )
  const liveRates: LiveBoxRate[] = (rates ?? []).flatMap((r) =>
    isPartCurrency(r.currency)
      ? [
          {
            partTypeId: r.part_type_id,
            partTypeName: typeName.get(r.part_type_id) ?? '',
            amount: Number(r.amount),
            currency: r.currency,
          },
        ]
      : [],
  )
  const liveSizes: LiveBoxSize[] = (sizes ?? []).flatMap((z) =>
    isPartCurrency(z.currency)
      ? [
          {
            amount: Number(z.amount),
            currency: z.currency,
            isActive: z.is_active,
          },
        ]
      : [],
  )

  const config = {
    settings: {
      id: settings.id,
      importFactor: Number(settings.import_factor),
      localSurcharge: Number(settings.local_surcharge),
      localRounding: isLocalRounding(settings.local_rounding)
        ? settings.local_rounding
        : ('none' as const),
    },
    brackets: liveBrackets,
    boxRates: liveRates,
    boxSizes: liveSizes,
  }

  const snapshots: QuoteConfigForNew['snapshots'] = {}
  for (const currency of PART_CURRENCIES) {
    const snapshot = buildLiveSnapshot(config, currency)
    if (snapshot) {
      snapshots[currency] = snapshot
    }
  }
  return { configured: true, snapshots }
}

/**
 * Los tipos de pieza que ofrece el selector de una línea: los activos, más los que una
 * cotización ya guardada usa (un tipo jubilado no puede desaparecer de una línea
 * vieja). `part_types` se lee con `parts.quote.write` desde B10.
 */
export async function getQuotePartTypeOptions(
  includeIds: readonly string[] = [],
): Promise<SelectOption[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('part_types')
    .select('id, name, is_active')
    .order('sort_order')
    .order('name')
  const wanted = new Set(includeIds)
  return (data ?? [])
    .filter((t) => t.is_active || wanted.has(t.id))
    .map((t) => ({
      value: t.id,
      label: t.is_active ? t.name : `${t.name} (inactivo)`,
    }))
}
