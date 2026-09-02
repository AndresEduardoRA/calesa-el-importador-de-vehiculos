'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  isDepreciationScope,
  type QuoteDepreciationFactorInput,
} from '@/features/configuracion/types'

// ── Ayuda del cotizador: factores de depreciación ──────────────────────────
//
// Se editan desde `DepreciationModal`, montado dentro del propio cotizador
// (alta y edición), no desde el panel de configuración. Esta feature es
// dueña de la escritura; el consumidor es `cotizaciones` (mismo reparto que
// `tax-actions` y `transport-actions`).
//
// ⚠ Ninguna de estas mutaciones altera una cotización guardada: el factor que
// se usó al cotizar queda congelado en `quotes.constants_snapshot` /
// `quotes.china_snapshot`, y ninguna lectura recalcula.
//
// El `updated_at` explícito de cada mutación es redundante —el trigger
// `set_updated_at()` lo pisa con `now()` igual— pero se manda para no divergir
// de `tax-actions` y `transport-actions`, que hacen exactamente lo mismo.

/**
 * Invalida las rutas del cotizador que leen la tabla: `/cotizaciones/nuevo`
 * (alta) y `/cotizaciones/[id]/editar` (edición) — el modal vive en las dos.
 *
 * El modal ya se refresca solo con `router.refresh()`, pero eso no alcanza a
 * otra pestaña/navegación: aunque ambas rutas declaran `dynamic =
 * 'force-dynamic'` —así que no hay Full Route Cache que pueda quedar vieja—,
 * el **Router Cache del cliente** sí puede servir las pills anteriores en una
 * navegación blanda o con el botón atrás. El `revalidatePath` emitido desde la
 * Server Action es lo que lo invalida. Mismo criterio que `updateDollarRates`,
 * acotado a las rutas que consumen el dato en vez de a todo el layout.
 */
function revalidateDepreciation() {
  revalidatePath('/cotizaciones/nuevo')
  revalidatePath('/cotizaciones/[id]/editar', 'page')
}

/** Valida el payload antes de tocar la BD. Devuelve el motivo, o `null`. */
function invalidPayload(input: QuoteDepreciationFactorInput): string | null {
  // El CHECK de la BD ya lo impide; se repite acá para devolver un mensaje
  // legible en vez del error crudo de Postgres.
  if (!isDepreciationScope(input.scope)) {
    return 'Variante de depreciación inválida'
  }
  if (!Number.isInteger(input.year)) {
    return 'El año es obligatorio'
  }
  if (!Number.isFinite(input.factor)) {
    return 'El factor es obligatorio'
  }
  // Sin tope superior a propósito: los factores de moto son multiplicadores
  // (5 … 30), no proporciones. Ver el comentario de la migración.
  if (input.factor < 0) {
    return 'El factor no puede ser negativo'
  }
  return null
}

/**
 * Alta de un factor — o **reactivación**, si ese año ya existe en esa variante.
 *
 * Es un `upsert` sobre `(scope, year)` y no un `insert` porque la baja es
 * lógica: un año dado de baja sigue ocupando su fila, así que "volver a
 * añadirlo" tiene que revivir esa fila en vez de fallar por duplicado.
 */
export async function createDepreciationFactor(
  input: QuoteDepreciationFactorInput,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const invalid = invalidPayload(input)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase.from('quote_depreciation_factors').upsert(
    {
      scope: input.scope,
      year: input.year,
      factor: input.factor,
      sort_order: input.sort_order,
      is_active: true,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
      created_by: user?.id ?? null,
    },
    { onConflict: 'scope,year' },
  )
  if (error) {
    return { error: error.message }
  }

  revalidateDepreciation()
  return { ok: true }
}

export async function updateDepreciationFactor(
  id: string,
  input: QuoteDepreciationFactorInput,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const invalid = invalidPayload(input)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase
    .from('quote_depreciation_factors')
    .update({
      scope: input.scope,
      year: input.year,
      factor: input.factor,
      sort_order: input.sort_order,
      is_active: input.is_active ?? true,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }

  revalidateDepreciation()
  return { ok: true }
}

/**
 * **Baja lógica**, no borrado: pone `is_active = false`.
 *
 * La fila se conserva para no perder la trazabilidad de qué factores existieron
 * —una cotización vieja puede tener congelado un factor que ya no se ofrece, y
 * conviene poder explicar de dónde salió—. El cotizador deja de mostrarla; el
 * editor la sigue viendo, con la posibilidad de reactivarla vía
 * `createDepreciationFactor` o `updateDepreciationFactor`.
 */
export async function deleteDepreciationFactor(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase
    .from('quote_depreciation_factors')
    .update({
      is_active: false,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }

  revalidateDepreciation()
  return { ok: true }
}
