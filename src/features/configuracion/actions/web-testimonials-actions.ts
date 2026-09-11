'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  canPublishWebTestimonial,
  validateConsentFields,
  validatePhotoRequiresScope,
  validateScopeTransition,
  validateWebTestimonialContent,
  type WebTestimonialConsentInput,
  type WebTestimonialConsentScope,
  type WebTestimonialContentInput,
} from '@/features/configuracion/lib/web-testimonials-validation'
import {
  WEB_TESTIMONIAL_PHOTO_BUCKET,
  webTestimonialPhotoPathFromPublicUrl,
} from '@/features/configuracion/lib/web-testimonial-photo-images'

type ServerClient = Awaited<ReturnType<typeof createClient>>

function revalidateTestimonialPaths() {
  revalidatePath('/configuracion/sitio-web')
  revalidatePath('/configuracion/sitio-web/testimonios')
}

function contentInputFromFormData(
  formData: FormData,
): WebTestimonialContentInput {
  return {
    clientName: String(formData.get('client_name') ?? ''),
    city: String(formData.get('city') ?? ''),
    quote: String(formData.get('quote') ?? ''),
    vehicleLabel: String(formData.get('vehicle_label') ?? ''),
  }
}

function consentInputFromFormData(
  formData: FormData,
): WebTestimonialConsentInput {
  return {
    givenBy: String(formData.get('consent_given_by') ?? ''),
    givenAt: String(formData.get('consent_given_at') ?? ''),
    channel: String(formData.get('consent_channel') ?? ''),
  }
}

function scopeFromFormData(formData: FormData): WebTestimonialConsentScope {
  return {
    city: formData.get('consent_scope_city') === 'true',
    photo: formData.get('consent_scope_photo') === 'true',
    vehicle: formData.get('consent_scope_vehicle') === 'true',
  }
}

function leadIdFromFormData(formData: FormData): string | null {
  return String(formData.get('lead_id') ?? '').trim() || null
}

function photoUrlFromFormData(formData: FormData): string | null {
  return String(formData.get('photo_url') ?? '').trim() || null
}

/**
 * La fecha del consentimiento importa por día, no por hora. Se fija al
 * mediodía UTC (mismo truco que `parseMaybeDate` en `@/lib/dates`) para que
 * el día calendario cargado no se corra un día para atrás al mostrarse en
 * America/La_Paz (UTC-4).
 */
function consentGivenAtToTimestamp(dateOnly: string): string {
  return `${dateOnly}T12:00:00.000Z`
}

/**
 * Borra del bucket `web-testimonials` los objetos de `urls` que ya no
 * referencia ninguna fila de `web_testimonials`. Calco de
 * `cleanupOrphanWebArticleCoverObjects`
 * (`@/features/configuracion/actions/web-articles-actions.ts`): obligatorio
 * con naming por hash, porque dos testimonios pueden compartir el mismo
 * objeto.
 */
async function cleanupOrphanWebTestimonialPhotoObjects(
  supabase: ServerClient,
  urls: (string | null)[],
) {
  const seen = new Set<string>()
  for (const url of urls) {
    if (!url || seen.has(url)) {
      continue
    }
    seen.add(url)
    const path = webTestimonialPhotoPathFromPublicUrl(url)
    if (!path) {
      continue
    } // URL ajena al bucket o formato desconocido: no tocar.
    const { count } = await supabase
      .from('web_testimonials')
      .select('id', { count: 'exact', head: true })
      .eq('photo_url', url)
    if ((count ?? 0) === 0) {
      await supabase.storage.from(WEB_TESTIMONIAL_PHOTO_BUCKET).remove([path])
    }
  }
}

export async function createWebTestimonial(formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const contentResult = validateWebTestimonialContent(
    contentInputFromFormData(formData),
  )
  if (!contentResult.ok) {
    return { error: contentResult.errors.join(' · ') }
  }

  const scope = scopeFromFormData(formData)
  const photoUrl = photoUrlFromFormData(formData)

  const photoError = validatePhotoRequiresScope(scope.photo, photoUrl)
  if (photoError) {
    return { error: photoError }
  }

  const leadId = leadIdFromFormData(formData)
  const supabase = await createClient()

  // No hay fila previa: cualquier falla de acá en adelante dejaría `photoUrl`
  // (ya subido por el cliente) sin ninguna fila que lo referencie — rollback
  // real, igual que `createWebArticle`.
  async function fail(message: string) {
    if (photoUrl) {
      await cleanupOrphanWebTestimonialPhotoObjects(supabase, [photoUrl])
    }
    return { error: message }
  }

  // El consentimiento es opcional como conjunto al crear: o los tres campos
  // quedan en blanco (borrador sin consentimiento todavía) o los tres se
  // cargan juntos y válidos — no un subconjunto.
  const consentRaw = consentInputFromFormData(formData)
  const consentProvided =
    consentRaw.givenBy.trim() !== '' ||
    consentRaw.givenAt.trim() !== '' ||
    consentRaw.channel.trim() !== ''

  let consentPayload: {
    consent_given_by: string | null
    consent_given_at: string | null
    consent_channel: string | null
  } = {
    consent_given_by: null,
    consent_given_at: null,
    consent_channel: null,
  }

  if (consentProvided) {
    const consentResult = validateConsentFields(consentRaw, new Date())
    if (!consentResult.ok) {
      return fail(consentResult.errors.join(' · '))
    }
    consentPayload = {
      consent_given_by: consentResult.data.consent_given_by,
      consent_given_at: consentGivenAtToTimestamp(
        consentResult.data.consent_given_at,
      ),
      consent_channel: consentResult.data.consent_channel,
    }
  }

  const { data: last } = await supabase
    .from('web_testimonials')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()
  const nextOrder = last ? last.sort_order + 1 : 0

  const { data, error } = await supabase
    .from('web_testimonials')
    .insert({
      ...contentResult.data,
      lead_id: leadId,
      photo_url: photoUrl,
      consent_scope_city: scope.city,
      consent_scope_photo: scope.photo,
      consent_scope_vehicle: scope.vehicle,
      ...consentPayload,
      sort_order: nextOrder,
    })
    .select('id')
    .maybeSingle()

  if (error) {
    return fail(error.message)
  }
  if (!data) {
    return fail('No se pudo crear el testimonio.')
  }

  revalidateTestimonialPaths()
  return { ok: true }
}

export async function updateWebTestimonial(id: string, formData: FormData) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { data: current, error: currentError } = await supabase
    .from('web_testimonials')
    .select(
      'consent_given_by, consent_given_at, consent_channel, consent_scope_city, consent_scope_photo, consent_scope_vehicle, consent_withdrawn_at, photo_url',
    )
    .eq('id', id)
    .maybeSingle()

  if (currentError) {
    return { error: currentError.message }
  }
  if (!current) {
    return {
      error:
        'No se pudo guardar: este testimonio ya no existe (puede que lo hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  if (current.consent_withdrawn_at != null) {
    return {
      error:
        'Este testimonio retiró su consentimiento y quedó de solo lectura: no se puede editar, solo borrar.',
    }
  }

  const contentResult = validateWebTestimonialContent(
    contentInputFromFormData(formData),
  )
  if (!contentResult.ok) {
    return { error: contentResult.errors.join(' · ') }
  }

  const nextScope = scopeFromFormData(formData)
  const currentScope: WebTestimonialConsentScope = {
    city: current.consent_scope_city,
    photo: current.consent_scope_photo,
    vehicle: current.consent_scope_vehicle,
  }
  const scopeErrors = validateScopeTransition(currentScope, nextScope)
  if (scopeErrors.length > 0) {
    return { error: scopeErrors.join(' · ') }
  }

  // Apagar la de foto fuerza `photo_url` a null sin importar qué mandó el
  // cliente: el bucket es público por URL, esconderlo en la vista no
  // alcanza — hay que borrar el objeto.
  const submittedPhotoUrl = nextScope.photo
    ? photoUrlFromFormData(formData)
    : null

  const photoError = validatePhotoRequiresScope(
    nextScope.photo,
    submittedPhotoUrl,
  )
  if (photoError) {
    return { error: photoError }
  }

  const leadId = leadIdFromFormData(formData)
  const currentPhotoUrl = current.photo_url

  // Si se subió una foto nueva (distinta a la que ya tenía la fila), una
  // falla de acá en adelante la deja sin ninguna referencia.
  async function fail(message: string) {
    if (submittedPhotoUrl && submittedPhotoUrl !== currentPhotoUrl) {
      await cleanupOrphanWebTestimonialPhotoObjects(supabase, [
        submittedPhotoUrl,
      ])
    }
    return { error: message }
  }

  // Quién/cuándo/canal no se editan una vez cargados: si se cargaron mal, se
  // borra el testimonio y se carga de nuevo.
  const locked = current.consent_given_by != null
  let consentPayload: Partial<{
    consent_given_by: string
    consent_given_at: string
    consent_channel: string
  }> = {}

  if (!locked) {
    const consentRaw = consentInputFromFormData(formData)
    const consentProvided =
      consentRaw.givenBy.trim() !== '' ||
      consentRaw.givenAt.trim() !== '' ||
      consentRaw.channel.trim() !== ''

    if (consentProvided) {
      const consentResult = validateConsentFields(consentRaw, new Date())
      if (!consentResult.ok) {
        return fail(consentResult.errors.join(' · '))
      }
      consentPayload = {
        consent_given_by: consentResult.data.consent_given_by,
        consent_given_at: consentGivenAtToTimestamp(
          consentResult.data.consent_given_at,
        ),
        consent_channel: consentResult.data.consent_channel,
      }
    }
  }

  const { data, error } = await supabase
    .from('web_testimonials')
    .update({
      ...contentResult.data,
      lead_id: leadId,
      photo_url: submittedPhotoUrl,
      consent_scope_city: nextScope.city,
      consent_scope_photo: nextScope.photo,
      consent_scope_vehicle: nextScope.vehicle,
      ...consentPayload,
    })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return fail(error.message)
  }
  if (!data) {
    return fail(
      'No se pudo guardar: este testimonio ya no existe (puede que lo hayan borrado desde otra pestaña). Recargá la lista.',
    )
  }

  // Reemplazo/quite de foto: la vieja queda sin usar del lado de esta fila —
  // refcount antes de borrarla, por si otro testimonio comparte el objeto.
  if (current.photo_url && current.photo_url !== submittedPhotoUrl) {
    await cleanupOrphanWebTestimonialPhotoObjects(supabase, [current.photo_url])
  }

  revalidateTestimonialPaths()
  return { ok: true }
}

export async function setWebTestimonialPublished(
  id: string,
  published: boolean,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  if (published) {
    const { data: current, error: currentError } = await supabase
      .from('web_testimonials')
      .select(
        'consent_given_by, consent_given_at, consent_channel, consent_withdrawn_at',
      )
      .eq('id', id)
      .maybeSingle()

    if (currentError) {
      return { error: currentError.message }
    }
    if (!current) {
      return {
        error:
          'No se pudo actualizar: este testimonio ya no existe (puede que lo hayan borrado desde otra pestaña). Recargá la lista.',
      }
    }

    const canPublish = canPublishWebTestimonial(current)
    if (!canPublish.ok) {
      return { error: canPublish.error }
    }
  }

  const { data, error } = await supabase
    .from('web_testimonials')
    .update({ is_published: published })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo actualizar: este testimonio ya no existe (puede que lo hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  revalidateTestimonialPaths()
  return { ok: true }
}

export async function withdrawWebTestimonialConsent(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { data: current, error: currentError } = await supabase
    .from('web_testimonials')
    .select('photo_url, consent_withdrawn_at')
    .eq('id', id)
    .maybeSingle()

  if (currentError) {
    return { error: currentError.message }
  }
  if (!current) {
    return {
      error:
        'No se pudo actualizar: este testimonio ya no existe (puede que lo hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  if (current.consent_withdrawn_at != null) {
    return { ok: true } // idempotente: ya estaba retirado
  }

  const { data, error } = await supabase
    .from('web_testimonials')
    .update({
      consent_withdrawn_at: new Date().toISOString(),
      is_published: false,
      photo_url: null,
    })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo actualizar: este testimonio ya no existe (puede que lo hayan borrado desde otra pestaña). Recargá la lista.',
    }
  }

  if (current.photo_url) {
    await cleanupOrphanWebTestimonialPhotoObjects(supabase, [current.photo_url])
  }

  revalidateTestimonialPaths()
  return { ok: true }
}

export async function deleteWebTestimonial(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  // Se lee ANTES del DELETE: después ya no hay a quién preguntarle qué foto
  // tenía este testimonio.
  const { data: current } = await supabase
    .from('web_testimonials')
    .select('photo_url')
    .eq('id', id)
    .maybeSingle()

  const { error } = await supabase
    .from('web_testimonials')
    .delete()
    .eq('id', id)

  if (error) {
    return { error: error.message }
  }

  if (current?.photo_url) {
    await cleanupOrphanWebTestimonialPhotoObjects(supabase, [current.photo_url])
  }

  revalidateTestimonialPaths()
  return { ok: true }
}

export async function reorderWebTestimonials(orderedIds: string[]) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from('web_testimonials')
        .update({ sort_order: index })
        .eq('id', id),
    ),
  )

  const failed = results.find((r) => r.error)
  if (failed?.error) {
    return { error: failed.error.message }
  }

  revalidateTestimonialPaths()
  return { ok: true }
}
