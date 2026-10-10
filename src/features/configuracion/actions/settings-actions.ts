'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  validateQuoteSetting,
  type QuoteSettingValue,
} from '@/features/configuracion/lib/quote-settings'
import {
  AUTO_NOTE_SUFFIX,
  FORMULA_KEYS_BY_SOURCE,
  PRESENTATION_KEYS,
  isVersionedQuoteSetting,
} from '@/features/configuracion/lib/quote-formula'
import {
  validateWebSettingsInput,
  type WebSettingsInput,
} from '@/features/configuracion/lib/web-settings-validation'
import {
  recalculatePublicPricesAfterFormulaPublish,
  recalculatePublicPricesAfterRateChange,
  recalculatePublicPricesForOrigins,
} from '@/features/cotizaciones/public-price-actions'
import type { ImportSource } from '@/types/database'

/** Las claves de `RATE_KEYS` que de verdad alimentan el motor de precio
 * público (`QuoteRates` sólo tiene `blue_dollar`/`official_dollar`) — hoy son
 * las dos únicas que tiene `RATE_KEYS`, ver `configuracion/lib/quote-formula.ts`. */
const PUBLIC_PRICE_RATE_KEYS = new Set([
  'quote_official_dollar',
  'quote_blue_dollar',
])

/** «flete: 900 → 950, desde el cotizador» — el `note` que exige publicar. */
function autoNote(key: string, before: unknown, after: QuoteSettingValue) {
  const short = key.replace(/^quote_/, '')
  return `${short}: ${String(before ?? '—')} → ${String(after)}${AUTO_NOTE_SUFFIX}`
}

/**
 * Actualiza **un solo** valor por defecto del cotizador desde el ⚙ de la celda
 * correspondiente del wizard. Enruta según si la clave se versiona o no:
 *
 * - **No versionada** (2 tasas + 21 ajustes de presentación) → el RPC
 *   `update_quote_constants` de siempre, que hace `coalesce` columna a
 *   columna: mandar una única clave deja el resto intacto.
 * - **Versionada** (las 28 constantes de cálculo) → publica la versión N+1 de
 *   **ese origen** en `quote_formula_versions`, con la clave cambiada y una
 *   `note` autogenerada. Las columnas homónimas de `app_settings` quedaron
 *   inertes y ya nadie las lee.
 *
 * POR QUÉ HACE FALTA `source`. 12 de las 28 claves versionadas pertenecen a USA
 * y a China a la vez (`quote_flete`, `quote_sure_percent`, los cinco
 * `quote_policy_*`…): con `(key, value)` sola es imposible saber qué versión
 * publicar. Es exactamente el acoplamiento que este trabajo quita — antes las
 * dos leían la misma columna, así que mover el flete de USA movía el de China.
 *
 * EL GATE SIGUE SIENDO `checkAdminOrOwner()` Y NO `requireRole`. La llama un
 * Client Component: `requireRole` redirige, y un `NEXT_REDIRECT` deja al
 * llamador sin el `{ error }` que espera para el toast. El candado real es
 * doble — acá y en las RPC, que son `SECURITY DEFINER` con su propio chequeo de
 * rol y su propia validación de `params` (la de TypeScript es UX: PostgREST
 * expone las RPC al navegador).
 */
export async function updateQuoteSetting(
  key: string,
  value: QuoteSettingValue,
  source: ImportSource,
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

  if (!isVersionedQuoteSetting(key)) {
    const { error } = await supabase.rpc('update_quote_constants', {
      p_constants: { [key]: value },
    })
    if (error) {
      return { error: error.message }
    }
    if (PUBLIC_PRICE_RATE_KEYS.has(key)) {
      await recalculatePublicPricesAfterRateChange()
    }
    return { ok: true }
  }

  if (!(FORMULA_KEYS_BY_SOURCE[source] as readonly string[]).includes(key)) {
    return { error: `«${key}» no pertenece a la fórmula de ${source}.` }
  }
  if (typeof value !== 'number') {
    return { error: 'Valor numérico inválido' }
  }

  // La publicada vigente es la base de la N+1 y, a la vez, el testigo del
  // publish optimista: si otro admin publica en el medio, la RPC falla ruidosa
  // en vez de pisar en silencio.
  const { data: current, error: readError } = await supabase
    .from('quote_formula_versions')
    .select('id, params')
    .eq('import_source', source)
    .eq('status', 'published')
    .maybeSingle<{ id: string; params: Record<string, number> }>()

  if (readError) {
    return { error: readError.message }
  }
  if (!current) {
    return { error: `No hay una fórmula publicada para ${source}.` }
  }

  const note = autoNote(key, current.params?.[key], value)

  // Dos RPC y no una: la migración no trae un «cambiar un parámetro», y
  // agregarla sería otra migración. `save_draft` sobreescribe el borrador
  // abierto de ese origen si lo hubiera (`qfv_one_draft_uq`) — hoy es
  // inofensivo porque no existe la pantalla que los crea; ver el README de
  // cotizaciones.
  const { data: draftId, error: draftError } = await supabase.rpc(
    'quote_formula_save_draft',
    {
      p_source: source,
      p_params: { ...current.params, [key]: value },
      p_note: note,
    },
  )
  if (draftError) {
    return { error: draftError.message }
  }

  const { error: publishError } = await supabase.rpc('quote_formula_publish', {
    p_draft_id: draftId as string,
    p_expected_published_id: current.id,
    p_note: note,
  })
  if (publishError) {
    return { error: publishError.message }
  }
  await recalculatePublicPricesAfterFormulaPublish(source)
  return { ok: true }
}

/**
 * Guarda varios ajustes de presentación en una sola sentencia. El modal del
 * encabezado lo necesita para cambiar a la vez el modo por defecto y sus
 * opciones visibles: hacerlo clave por clave podría dejar temporalmente
 * oculto el propio modo por defecto, algo que los CHECK de `app_settings`
 * prohíben.
 */
export async function updateQuotePresentationSettings(
  updates: Record<string, QuoteSettingValue>,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const entries = Object.entries(updates)
  if (entries.length === 0) {
    return { error: 'No hay ajustes para guardar.' }
  }

  const allowed = new Set<string>(PRESENTATION_KEYS)
  for (const [key, value] of entries) {
    if (!allowed.has(key)) {
      return { error: `«${key}» no es un ajuste de presentación.` }
    }
    const invalid = validateQuoteSetting(key, value)
    if (invalid) {
      return { error: invalid }
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('update_quote_constants', {
    p_constants: updates,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

/**
 * Cambia juntos los tres nombres visibles que tienen modo en el cotizador.
 * Son copy de presentación, no parámetros de fórmula: se escriben en el mismo
 * RPC no versionado que el modo y `show_bob`, sin publicar una versión N+1.
 */
export async function updateQuoteExchangeLabels(input: {
  official: string
  blue: string
  unified: string
}) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const values = {
    quote_label_official: input.official.trim(),
    quote_label_blue: input.blue.trim(),
    quote_label_unified: input.unified.trim(),
  }
  for (const [key, value] of Object.entries(values)) {
    const invalid = validateQuoteSetting(key, value)
    if (invalid) {
      return { error: invalid }
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('update_quote_constants', {
    p_constants: values,
  })
  if (error) {
    return { error: error.message }
  }

  // Las etiquetas se resuelven al renderizar cotizadores, listado y exports;
  // invalida el layout para que el próximo render de cualquier ruta las lea.
  revalidatePath('/', 'layout')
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

  // Momento 2 de docs/precio-publico.md §5.2: mover el TC recalcula USA, China
  // y Oficina en una action aparte, NO en la misma transacción que
  // `update_quote_constants` (evitar tocar de nuevo esa función — historial de
  // regresiones por copia/pega, ver `20260916160000_fix_update_quote_constants_stale_columns.sql`).
  // La ventana entre el UPDATE y este recálculo no es cero, pero el precio
  // público no lo lee ninguna vista todavía: el costo real es cuando se
  // conecte `web.vehiculos_*` con el sello del §5.3, y ahí la falla es seria y
  // visible (el sitio muestra "sin precio"), no un número viejo.
  await recalculatePublicPricesAfterRateChange()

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
  const user = await getSessionUser(supabase)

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
 * Ventana de vigencia del sistema de "visto" (`app_settings.visited_ttl_hours`).
 * No es configuración de cotización, así que no pasa por
 * `update_quote_constants`: usa su propio RPC `update_visited_ttl`, que
 * además de `owner` deja pasar a `admin` — a diferencia de
 * `updateRegistrationOpen`/`updateCompanyInfo`, que escriben directo a
 * `app_settings` y por eso quedan atados a la RLS de sólo `owner`.
 *
 * `revalidatePath('/', 'layout')` porque el TTL no lo lee sólo esta pantalla:
 * lo lee `getVisitedInit()` desde los layouts `(dashboard)` y `(logistica)`
 * para hidratar el caché local de "visto" en cada sesión.
 */
export async function updateVisitedTtl(hours: number) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('update_visited_ttl', {
    p_hours: hours,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/', 'layout')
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
  const user = await getSessionUser(supabase)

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

/**
 * Los 17 campos de `web_settings` que edita `/configuracion/sitio-web`: los 9
 * de contenido/contacto/legal, los 5 interruptores de vitrina (`show_usa`,
 * `show_china`, `show_office`, `show_prices_bob`, `show_price_ranges` —
 * docs/precio-publico.md §7) y las 3 holguras del rango de precio público
 * (`price_range_slack_usa/china/office`). Los interruptores entraron acá
 * porque son la única forma de controlar qué aparece en el sitio público: sin
 * UI nadie podía prenderlos ni apagarlos a propósito, y un catálogo público
 * vacío no se podía diagnosticar desde el CRM (ver `docs/DECISIONES.md`).
 * `show_price_ranges` es la salvaguarda del §7: mientras esté en `false`, las
 * vistas de `web` son un no-op para el sitio — apagarlo desde acá (no sólo
 * `psql`) es la misma lección del 2026-09-16 que ya motivó a los otros 4.
 *
 * Siguen afuera a propósito `site_tagline` (una afirmación comercial sin
 * validar) y los 4 campos de política de cola (`queue_enabled`,
 * `contact_ttl_minutes`, `sticky_days`, `max_open_requests_default`): tienen
 * defaults sanos y un valor mal puesto desarma el reparto de contactos entre
 * asesores — ver `docs/DECISIONES.md`.
 *
 * Recalcula el precio público de los orígenes afectados (docs/precio-publico.md
 * §5.2): cambiar una holgura recalcula ese origen y sólo ése, porque el sello
 * de las vistas no mira la holgura y el «hasta» viejo seguiría publicado; y
 * prender `show_price_ranges` (false → true) recalcula los tres, porque ahí la
 * vista empieza a exigir un sello que nada garantizaba. Si coinciden, cada
 * origen se recalcula una vez. Si el recálculo falla el guardado devuelve el
 * error (y el interruptor vuelve a apagado). El `UPDATE` de `web_settings` ya
 * revalida `["ajustes","catalogo"]` en el sitio por el trigger.
 *
 * El gate real de escritura es la policy `"web_settings: admin/owner
 * gestionar"` (a diferencia de `app_settings`, acá SÍ alcanza con admin), así
 * que a diferencia de `updateCompanyInfo` el `!data` de abajo no debería
 * darse por RLS — sólo si la fila `id = 1` desapareciera entre el paso 1 y
 * el `UPDATE`. Se comprueba igual, por el mismo motivo: un `UPDATE` con RLS
 * de por medio nunca lanza error con cero filas afectadas.
 */
export async function updateWebSettings(formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)

  const { data: current, error: currentError } = await supabase
    .from('web_settings')
    .select(
      'whatsapp_fallback, show_price_ranges, price_range_slack_usa, price_range_slack_china, price_range_slack_office',
    )
    .eq('id', 1)
    .maybeSingle<{
      whatsapp_fallback: string | null
      show_price_ranges: boolean
      price_range_slack_usa: number
      price_range_slack_china: number
      price_range_slack_office: number
    }>()

  if (currentError) {
    return { error: currentError.message }
  }
  if (!current) {
    return {
      error: 'No se encontró la fila de configuración del sitio (id = 1).',
    }
  }

  const text = (key: string) => String(formData.get(key) ?? '')
  // Los interruptores no son checkboxes nativos (que llegarían como `"on"` o
  // ausentes): el `Switch` de la pantalla es controlado y emite su valor por
  // un `input` oculto, siempre presente, con `"true"`/`"false"`.
  const flag = (key: string) => formData.get(key) === 'true'
  // A diferencia de los interruptores, estos SÍ son inputs numéricos nativos.
  // Vacío o ausente es `NaN` a propósito: `Number('')` y `Number(null)` dan
  // `0`, y 0 significa «precio único, sin rango» (docs/precio-publico.md §4) —
  // un campo en blanco no puede publicar eso en silencio. Lo rechaza
  // `validateWebSettingsInput`.
  const numberField = (key: string) => {
    const raw = formData.get(key)
    return raw == null || String(raw).trim() === '' ? NaN : Number(raw)
  }
  const input: WebSettingsInput = {
    site_name: text('site_name'),
    whatsapp_fallback: text('whatsapp_fallback'),
    office_address: text('office_address'),
    office_city: text('office_city'),
    office_hours: text('office_hours'),
    facebook_url: text('facebook_url'),
    tiktok_url: text('tiktok_url'),
    legal_business_name: text('legal_business_name'),
    tax_id: text('tax_id'),
    show_usa: flag('show_usa'),
    show_china: flag('show_china'),
    show_office: flag('show_office'),
    show_prices_bob: flag('show_prices_bob'),
    show_price_ranges: flag('show_price_ranges'),
    price_range_slack_usa: numberField('price_range_slack_usa'),
    price_range_slack_china: numberField('price_range_slack_china'),
    price_range_slack_office: numberField('price_range_slack_office'),
  }

  const result = validateWebSettingsInput(input, current.whatsapp_fallback)
  if (!result.ok) {
    return { error: result.errors.join(' · ') }
  }

  const { data, error } = await supabase
    .from('web_settings')
    .update({ ...result.data, updated_by: user?.id ?? null })
    .eq('id', 1)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo guardar: no se encontró la fila de configuración del sitio.',
    }
  }

  // Qué orígenes hay que recalcular, en una sola lista para no recalcular dos
  // veces el mismo si coinciden los dos motivos:
  //  · prender `show_price_ranges` (false → true): los TRES. Mientras estuvo
  //    apagado la vista ignoraba el sello y nada obligó a que existiera; sin
  //    este recálculo el sitio mostraría «Consultar precio» hasta que cada
  //    ficha se volviera a guardar. Apagarlo, o guardar con él ya prendido, no
  //    recalcula nada: el sello no cambió.
  //  · cambiar la holgura de un origen: sólo ése. Cambia el «hasta» ya
  //    materializado, y el sello de las vistas no mira la holgura.
  const switchedOn = !current.show_price_ranges && result.data.show_price_ranges
  const slackChanged = (
    [
      ['usa', current.price_range_slack_usa, result.data.price_range_slack_usa],
      [
        'china',
        current.price_range_slack_china,
        result.data.price_range_slack_china,
      ],
      [
        'office',
        current.price_range_slack_office,
        result.data.price_range_slack_office,
      ],
    ] as const
  )
    .filter(([, before, after]) => before !== after)
    .map(([origin]) => origin)
  const origins = switchedOn
    ? (['usa', 'china', 'office'] as const)
    : slackChanged

  if (origins.length > 0) {
    const failure = await recalculatePublicPricesForOrigins(origins)
    if (failure) {
      // Lo demás ya quedó guardado. Un interruptor prendido con precios sin
      // sellar es el estado que este recálculo existe para evitar, y volver a
      // guardar con él prendido ya no recalcularía (false → true es lo único
      // que lo dispara): se lo devuelve a apagado para que reintentar sea
      // volver a guardar.
      let revertError: string | null = null
      if (switchedOn) {
        const { error: revert } = await supabase
          .from('web_settings')
          .update({ show_price_ranges: false, updated_by: user?.id ?? null })
          .eq('id', 1)
        revertError = revert?.message ?? null
      }
      revalidatePath('/configuracion')
      revalidatePath('/configuracion/sitio-web')
      return {
        error: `Los ajustes se guardaron, pero no se pudo recalcular el precio público (${failure}). ${
          switchedOn
            ? revertError
              ? `Además no se pudo volver a apagar «Mostrar el precio como rango» (${revertError}): apagarlo a mano.`
              : '«Mostrar el precio como rango» quedó apagado; guardar de nuevo reintenta el recálculo.'
            : 'El sitio puede seguir mostrando el rango anterior en esos orígenes.'
        }`,
      }
    }
  }

  revalidatePath('/configuracion')
  revalidatePath('/configuracion/sitio-web')
  return { ok: true }
}

/**
 * País predeterminado global de Configuración › Puertos — capa `app_settings`
 * de las dos que pide la especificación (la otra es la cookie personal,
 * `ports-default-actions.ts`). Mismo patrón que `updateCompanyInfo`: escribe
 * directo sobre `app_settings`, `null` es "sin fijar" (vuelve al primer país
 * con puertos), y el `.select('id').maybeSingle()` es lo que distingue "no
 * tenías permiso" de "no había nada que cambiar" — la policy de escritura es
 * `"app_settings: owner editar"`, sólo owner, así que un admin pasa el
 * `checkAdminOrOwner` de abajo pero la RLS le filtra la fila.
 */
export async function updatePortsDefaultCountry(country: string | null) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)

  const { data, error } = await supabase
    .from('app_settings')
    .update({
      ports_default_country: country,
      updated_by: user?.id ?? null,
    })
    .eq('id', 1)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: 'Sólo el dueño puede fijar el país global.' }
  }

  revalidatePath('/configuracion/puertos')
  return { ok: true }
}
