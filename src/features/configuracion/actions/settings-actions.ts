'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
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
 * el modal de dólar del topbar (`dollar-inputs.tsx`). Escribe vía el mismo RPC
 * `update_quote_constants` que `updateQuoteSetting`.
 *
 * El gate es `checkAdminOrOwner` y no `requireRole` porque la llama un Client
 * Component: `requireRole` redirige, y un `NEXT_REDIRECT` deja al llamador sin
 * el `{ error }` que espera para mostrar el toast. El candado real es doble —
 * acá y en el RPC, que es `SECURITY DEFINER` con su propio chequeo de rol.
 */
export async function updateDollarRates(formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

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
  // El tipo de cambio lo lee el layout de `(dashboard)` para el topbar, así que
  // el dato vive en todas las rutas del grupo, no en una página.
  revalidatePath('/', 'layout')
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

/**
 * Datos del EMISOR que se imprimen en los comprobantes de venta: razón social,
 * NIT, dirección y teléfono.
 *
 * NO usa el RPC `update_quote_constants` —el camino de `updateDollarRates`—
 * porque ese lista columna a columna sólo las `quote_*`: no acepta `company_*`,
 * y meterle datos que no son constantes de cálculo lo desdibujaría. Escribe
 * directo sobre `app_settings`, como `updateRegistrationOpen`.
 *
 * Los cuatro campos son opcionales y se guardan como `null` cuando vienen
 * vacíos: un negocio a medio configurar no debe romper nada, y una cadena vacía
 * obligaría a cada lector a distinguir `''` de `null`.
 */
export async function updateCompanyInfo(formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const text = (key: string) => {
    const v = formData.get(key)
    const s = typeof v === 'string' ? v.trim() : ''
    return s === '' ? null : s
  }

  // `.select()` + comprobar la fila NO es decorativo: la policy de escritura es
  // `"app_settings: owner editar"`, o sea SÓLO owner. Un admin pasa el
  // `checkAdminOrOwner` de arriba pero la RLS le filtra la fila, y el UPDATE
  // termina con CERO FILAS y sin error — PostgREST no distingue "no tenías
  // permiso" de "no había nada que cambiar". Sin esto, un admin vería
  // "Guardado" sin que se guardara nada. Mismo problema que se documentó en la
  // Fase 1 (T6) para `quotes`.
  const { data, error } = await supabase
    .from('app_settings')
    .update({
      company_legal_name: text('company_legal_name'),
      company_tax_id: text('company_tax_id'),
      company_address: text('company_address'),
      company_phone: text('company_phone'),
      updated_by: user?.id ?? null,
    })
    .eq('id', 1)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: 'Sólo el dueño puede editar los datos del negocio.' }
  }

  revalidatePath('/configuracion')
  return { ok: true }
}
