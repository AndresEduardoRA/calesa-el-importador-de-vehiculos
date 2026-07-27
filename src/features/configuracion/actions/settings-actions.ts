'use server'

import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner, requireRole } from '@/features/auth/lib/auth'
import {
  validateQuoteSetting,
  type QuoteSettingValue,
} from '@/features/configuracion/lib/quote-settings'

/**
 * Actualiza **un solo** valor por defecto del cotizador (`app_settings`), desde
 * el ⚙ de la celda correspondiente del wizard.
 *
 * Escribe por el RPC `update_quote_constants`, que hace `coalesce` columna a
 * columna: mandar una única clave deja el resto de constantes intactas.
 */
export async function updateQuoteSetting(
  key: string,
  value: QuoteSettingValue,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const invalid = validateQuoteSetting(key, value)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('update_quote_constants', {
    p_constants: { [key]: value },
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

/**
 * Actualiza sólo el tipo de cambio (dólar oficial y paralelo) — atajo usado por
 * el panel de dólar del dashboard admin (`dollar-inputs.tsx`). Escribe vía el
 * mismo RPC `update_quote_constants` que `updateQuoteSetting`.
 */
export async function updateDollarRates(formData: FormData) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  const official = Number(formData.get('quote_official_dollar'))
  const blue = Number(formData.get('quote_blue_dollar'))

  if (!Number.isFinite(official) || official <= 0) {
    return { error: 'Dólar oficial inválido' }
  }
  if (!Number.isFinite(blue) || blue <= 0) {
    return { error: 'Dólar paralelo inválido' }
  }

  const { error } = await supabase.rpc('update_quote_constants', {
    p_constants: { quote_official_dollar: official, quote_blue_dollar: blue },
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

/**
 * Abre/cierra el registro de nuevos usuarios. No es configuración de
 * cotización: se edita desde el panel de configuración, no desde el wizard.
 */
export async function updateRegistrationOpen(open: boolean) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase
    .from('app_settings')
    .update({ registration_open: open, updated_by: user?.id ?? null })
    .eq('id', 1)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
