/**
 * Lo que `ProfilePersonalForm` le agrega al `FormData` antes de llamar a
 * `updateProfile` — sin I/O (subir la foto es del componente), para poder
 * probar qué campos viajan.
 */

/** Qué pasó con la foto desde el último guardado. */
export type AvatarChange =
  { kind: 'keep' } | { kind: 'remove' } | { kind: 'replace'; url: string }

export interface PersonalFormExtras {
  avatar: AvatarChange
  /** Código de país con su `+` (ej. `+591`). */
  dialCode: string
  phoneLocal: string
}

/**
 * `avatar_url` viaja sólo si la foto cambió: una URL nueva, o vacío si se
 * quitó. Sin cambio no va el campo, y `updateProfile` no lo valida ni lo
 * escribe — reenviar el valor guardado hacía que un avatar que no es del
 * bucket propio (los del seed, uno puesto por otra vía) rechazara cualquier
 * guardado de Nombre, Dirección o Bio.
 */
export function setPersonalFormFields(
  fd: FormData,
  { avatar, dialCode, phoneLocal }: PersonalFormExtras,
): void {
  if (avatar.kind === 'replace') {
    fd.set('avatar_url', avatar.url)
  } else if (avatar.kind === 'remove') {
    fd.set('avatar_url', '')
  } else {
    fd.delete('avatar_url')
  }
  const local = phoneLocal.trim()
  fd.set('phone', local ? dialCode + local : '')
}
