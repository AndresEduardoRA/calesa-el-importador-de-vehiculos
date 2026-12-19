/**
 * Validación pura de `public.web_settings` — sin I/O, para que
 * `actions/settings-actions.ts#updateWebSettings` y su test compartan una
 * sola definición de las reglas.
 *
 * La base sigue siendo el candado real (`web_settings_whatsapp_chk` +
 * la policy `admin/owner`); esto es UX, y en el caso del WhatsApp es
 * deliberadamente MÁS estricto que el `CHECK` de la base: un número local
 * de 8 dígitos pasa `^\+?[0-9]{8,15}$` pero arma un `wa.me` que no abre sin
 * código de país, así que acá el `+` es obligatorio y se exige más de 8
 * dígitos. Espacios, guiones y paréntesis se normalizan antes de validar —
 * no son un error de tipeo, es como la gente copia un número.
 */

export interface WebSettingsInput {
  site_name: string
  whatsapp_fallback: string
  office_address: string
  office_city: string
  office_hours: string
  facebook_url: string
  tiktok_url: string
  legal_business_name: string
  tax_id: string
  show_usa: boolean
  show_china: boolean
  show_office: boolean
  show_prices_bob: boolean
  show_price_ranges: boolean
  price_range_slack_usa: number
  price_range_slack_china: number
  price_range_slack_office: number
}

export interface WebSettingsUpdatePayload {
  site_name: string
  whatsapp_fallback: string | null
  office_address: string | null
  office_city: string | null
  office_hours: string | null
  facebook_url: string | null
  tiktok_url: string | null
  legal_business_name: string | null
  tax_id: string | null
  show_usa: boolean
  show_china: boolean
  show_office: boolean
  show_prices_bob: boolean
  show_price_ranges: boolean
  price_range_slack_usa: number
  price_range_slack_china: number
  price_range_slack_office: number
}

export type WebSettingsValidationResult =
  { ok: true; data: WebSettingsUpdatePayload } | { ok: false; errors: string[] }

const WHATSAPP_PATTERN = /^\+[0-9]{9,15}$/

const SOCIAL_DOMAINS = {
  facebook_url: 'facebook.com',
  tiktok_url: 'tiktok.com',
} as const

/** `''` o sólo espacios → `null`; si no, el valor trimeado. */
function normalize(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/** Además del trim, saca espacios, guiones y paréntesis internos — cómo
 * la gente suele copiar/pegar un número, no un error a rechazar. */
function normalizeWhatsapp(value: string): string | null {
  const stripped = value.replace(/[\s\-()]+/g, '')
  return stripped === '' ? null : stripped
}

function validateSocialUrl(
  key: keyof typeof SOCIAL_DOMAINS,
  label: string,
  value: string,
): { value: string | null; error?: string } {
  const normalized = normalize(value)
  if (normalized == null) {
    return { value: null }
  }

  const domain = SOCIAL_DOMAINS[key]
  let url: URL
  try {
    url = new URL(normalized)
  } catch {
    return {
      value: null,
      error: `${label}: tiene que ser una URL de ${domain}`,
    }
  }

  const validHost = url.hostname === domain || url.hostname === `www.${domain}`
  if (url.protocol !== 'https:' || !validHost) {
    return {
      value: null,
      error: `${label}: tiene que ser una URL de ${domain}`,
    }
  }

  return { value: normalized }
}

/**
 * Valida y normaliza los 13 campos editables desde `/configuracion/sitio-web`.
 * `currentWhatsapp` es el valor hoy guardado en la base: hace falta para
 * la regla "si ya hay número, se puede cambiar, no vaciar".
 */
export function validateWebSettingsInput(
  input: WebSettingsInput,
  currentWhatsapp: string | null,
): WebSettingsValidationResult {
  const errors: string[] = []

  const siteName = input.site_name.trim()
  if (siteName === '') {
    errors.push('El nombre del sitio no puede quedar vacío')
  }

  const whatsapp = normalizeWhatsapp(input.whatsapp_fallback)
  if (whatsapp == null) {
    if (currentWhatsapp != null) {
      errors.push(
        'Ya hay un WhatsApp de respaldo cargado: se puede cambiar, no vaciar',
      )
    }
  } else if (!WHATSAPP_PATTERN.test(whatsapp)) {
    errors.push(
      'El WhatsApp de respaldo tiene que empezar con "+", seguido del código de país y el número',
    )
  }

  const facebook = validateSocialUrl(
    'facebook_url',
    'Facebook',
    input.facebook_url,
  )
  if (facebook.error) {
    errors.push(facebook.error)
  }

  const tiktok = validateSocialUrl('tiktok_url', 'TikTok', input.tiktok_url)
  if (tiktok.error) {
    errors.push(tiktok.error)
  }

  // Espeja el CHECK `web_settings_price_range_slack_{usa,china,office}_chk`
  // (0 a 1): `docs/DECISIONES.md` › «Sitio público y portal», una holgura por origen.
  const slackFields: [key: keyof WebSettingsInput, label: string][] = [
    ['price_range_slack_usa', 'La holgura de USA'],
    ['price_range_slack_china', 'La holgura de China'],
    ['price_range_slack_office', 'La holgura de Oficina'],
  ]
  for (const [key, label] of slackFields) {
    const value = input[key] as number
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      errors.push(
        `${label} tiene que ser un número entre 0 y 1 (0 = precio único, sin rango)`,
      )
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    data: {
      site_name: siteName,
      whatsapp_fallback: whatsapp,
      office_address: normalize(input.office_address),
      office_city: normalize(input.office_city),
      office_hours: normalize(input.office_hours),
      facebook_url: facebook.value,
      tiktok_url: tiktok.value,
      legal_business_name: normalize(input.legal_business_name),
      tax_id: normalize(input.tax_id),
      // Los interruptores de vitrina son booleans puros: `NOT NULL DEFAULT
      // true`/`false` sin `CHECK` propio, así que no hay ninguna regla de la
      // base que replicar acá. Pasan tal cual.
      show_usa: input.show_usa,
      show_china: input.show_china,
      show_office: input.show_office,
      show_prices_bob: input.show_prices_bob,
      show_price_ranges: input.show_price_ranges,
      price_range_slack_usa: input.price_range_slack_usa,
      price_range_slack_china: input.price_range_slack_china,
      price_range_slack_office: input.price_range_slack_office,
    },
  }
}
