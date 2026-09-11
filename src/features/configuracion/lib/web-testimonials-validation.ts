/**
 * Validación pura de `public.web_testimonials` — sin I/O, para que
 * `actions/web-testimonials-actions.ts` y su test compartan una sola
 * definición de las reglas.
 *
 * Tres familias de reglas, cada una con su propia razón de ser:
 *
 * 1. Contenido (`validateWebTestimonialContent`): la base solo exige
 *    `client_name`/`quote` no vacíos (`web_testimonials_quote_not_blank_chk`,
 *    y `client_name` es `NOT NULL`); acá se repite por UX antes del viaje al
 *    servidor.
 * 2. Consentimiento (`validateConsentFields`, `validateScopeTransition`,
 *    `validatePhotoRequiresScope`): quién/cuándo/por qué canal autorizó, y el
 *    alcance (ciudad/foto/vehículo) — ver la migración
 *    `20260911190000_web_testimonios_alcance_y_bucket.sql`.
 * 3. Publicación (`canPublishWebTestimonial`): mismas condiciones que el
 *    `WHERE` de `web.testimonios`, para no descubrir el rechazo recién en el
 *    error de la action.
 */

export const WEB_TESTIMONIAL_CONSENT_CHANNELS = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'llamada', label: 'Llamada' },
  { value: 'presencial', label: 'Presencial' },
  { value: 'email', label: 'Email' },
  { value: 'formulario', label: 'Formulario' },
  { value: 'otro', label: 'Otro' },
] as const

export type WebTestimonialConsentChannel =
  (typeof WEB_TESTIMONIAL_CONSENT_CHANNELS)[number]['value']

export function isWebTestimonialConsentChannel(
  value: string,
): value is WebTestimonialConsentChannel {
  return WEB_TESTIMONIAL_CONSENT_CHANNELS.some((c) => c.value === value)
}

export interface WebTestimonialConsentScope {
  city: boolean
  photo: boolean
  vehicle: boolean
}

const SCOPE_LABELS: Record<keyof WebTestimonialConsentScope, string> = {
  city: 'ciudad',
  photo: 'foto',
  vehicle: 'vehículo',
}

// ── Contenido ────────────────────────────────────────────────────────────

export interface WebTestimonialContentInput {
  clientName: string
  city: string
  quote: string
  vehicleLabel: string
}

export interface WebTestimonialContentPayload {
  client_name: string
  city: string | null
  quote: string
  vehicle_label: string | null
}

export type WebTestimonialContentResult =
  | { ok: true; data: WebTestimonialContentPayload }
  | { ok: false; errors: string[] }

/** `''` o solo espacios → `null`; si no, el valor recortado. */
function normalize(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export function validateWebTestimonialContent(
  input: WebTestimonialContentInput,
): WebTestimonialContentResult {
  const errors: string[] = []

  const clientName = input.clientName.trim()
  if (clientName === '') {
    errors.push('El nombre del cliente no puede quedar vacío')
  }

  const quote = input.quote.trim()
  if (quote === '') {
    errors.push('El texto no puede quedar vacío')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    data: {
      client_name: clientName,
      city: normalize(input.city),
      quote,
      vehicle_label: normalize(input.vehicleLabel),
    },
  }
}

// ── Consentimiento ───────────────────────────────────────────────────────

export interface WebTestimonialConsentInput {
  givenBy: string
  givenAt: string
  channel: string
}

export interface WebTestimonialConsentPayload {
  consent_given_by: string
  consent_given_at: string
  consent_channel: WebTestimonialConsentChannel
}

export type WebTestimonialConsentResult =
  | { ok: true; data: WebTestimonialConsentPayload }
  | { ok: false; errors: string[] }

/**
 * `null` si `value` es una fecha válida y no futura respecto a `now`; si no,
 * el mensaje de error. `now` se recibe por parámetro (no `new Date()`
 * interno) para que el test sea determinístico.
 */
export function validateConsentGivenAt(
  value: string,
  now: Date,
): string | null {
  if (value.trim() === '') {
    return 'La fecha del consentimiento no puede quedar vacía'
  }
  const parsed = new Date(value)
  if (isNaN(parsed.getTime())) {
    return 'La fecha del consentimiento no es válida'
  }
  if (parsed.getTime() > now.getTime()) {
    return 'La fecha del consentimiento no puede ser futura'
  }
  return null
}

/** `null` si `value` es uno de los canales permitidos por
 * `web_testimonials_consent_channel_chk`; si no, el mensaje de error. */
export function validateConsentChannel(value: string): string | null {
  if (!isWebTestimonialConsentChannel(value)) {
    return 'El canal no es uno de los permitidos'
  }
  return null
}

/**
 * Valida el trío quién/cuándo/canal como una unidad: los tres se cargan
 * juntos la primera vez y no vuelven a tocarse después (ver
 * `web-testimonials-actions.ts`), así que no tiene sentido validarlos por
 * separado acá.
 */
export function validateConsentFields(
  input: WebTestimonialConsentInput,
  now: Date,
): WebTestimonialConsentResult {
  const errors: string[] = []

  const givenBy = input.givenBy.trim()
  if (givenBy === '') {
    errors.push('Falta quién autorizó el testimonio')
  }

  const dateError = validateConsentGivenAt(input.givenAt, now)
  if (dateError) {
    errors.push(dateError)
  }

  const channelError = validateConsentChannel(input.channel)
  if (channelError) {
    errors.push(channelError)
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    data: {
      consent_given_by: givenBy,
      consent_given_at: input.givenAt,
      consent_channel: input.channel as WebTestimonialConsentChannel,
    },
  }
}

/**
 * Las casillas de alcance se pueden apagar siempre, pero no prender después
 * de guardadas: eso es un permiso nuevo y va como testimonio nuevo, no una
 * edición de este. Solo aplica a un testimonio EXISTENTE — al crear uno
 * nuevo no hay `current` con qué comparar.
 */
export function validateScopeTransition(
  current: WebTestimonialConsentScope,
  next: WebTestimonialConsentScope,
): string[] {
  const errors: string[] = []
  for (const key of Object.keys(SCOPE_LABELS) as Array<
    keyof WebTestimonialConsentScope
  >) {
    if (next[key] && !current[key]) {
      errors.push(
        `No se puede activar el alcance de ${SCOPE_LABELS[key]} en un testimonio ya guardado: es un permiso nuevo, cargá un testimonio nuevo.`,
      )
    }
  }
  return errors
}

/** `null` si `photoUrl` es consistente con el alcance de foto; si no, el
 * mensaje de error. La foto solo se puede subir con la casilla prendida. */
export function validatePhotoRequiresScope(
  scopePhoto: boolean,
  photoUrl: string | null,
): string | null {
  if (photoUrl != null && !scopePhoto) {
    return 'No se puede cargar una foto sin el alcance de foto prendido.'
  }
  return null
}

// ── Publicación ──────────────────────────────────────────────────────────

export interface WebTestimonialConsentState {
  consent_given_by: string | null
  consent_given_at: string | null
  consent_channel: string | null
  consent_withdrawn_at: string | null
}

export type WebTestimonialPublishResult =
  { ok: true } | { ok: false; error: string }

/** Mismas condiciones que el `WHERE` de `web.testimonios`: publicar exige el
 * consentimiento completo, y un testimonio retirado no se puede republicar. */
export function canPublishWebTestimonial(
  row: WebTestimonialConsentState,
): WebTestimonialPublishResult {
  if (row.consent_withdrawn_at != null) {
    return {
      ok: false,
      error:
        'Este testimonio retiró su consentimiento: no se puede volver a publicar.',
    }
  }
  if (
    row.consent_given_by == null ||
    row.consent_given_at == null ||
    row.consent_channel == null
  ) {
    return {
      ok: false,
      error:
        'Falta cargar el consentimiento completo (quién autorizó, fecha y canal) para poder publicar.',
    }
  }
  return { ok: true }
}
