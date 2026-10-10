/**
 * El campo WhatsApp de «Redes y contacto» — sin I/O. Hay un solo número:
 * `public_whatsapp` es la fuente de verdad y `social_wa` queda igual a él
 * (`updateSocial` y `updatePublicProfile` escriben las dos). La normalización y
 * la validación son las de `configuracion/lib/public-profile`.
 */

import type { Profile } from '@/types/database'

/** Lo que muestra el campo: el público, o el social si todavía no se unificó. */
export function whatsappFieldValue(
  profile: Pick<Profile, 'public_whatsapp' | 'social_wa'>,
): string {
  return profile.public_whatsapp ?? profile.social_wa ?? ''
}

const FORMAT_HINT =
  'Con código de país, de 8 a 15 dígitos (ej. +59171234567). Los espacios y guiones se limpian solos.'

/** La pista bajo el campo; al asesor además le dice para qué lo usa el sitio. */
export function whatsappHint(role: Profile['role']): string {
  return role === 'advisor'
    ? `${FORMAT_HINT} Es el número que usa el sitio para contactarte.`
    : FORMAT_HINT
}

/** `wa.me` quiere sólo dígitos: sin `+`, espacios ni guiones. */
export function whatsappLinkValue(value: string): string {
  return value.replace(/\D/g, '')
}
