/** Helpers puros de presentación para la pantalla de roles y permisos. */

/**
 * Etiqueta de un módulo del catálogo de permisos. Lookup **con caída** al
 * propio valor: un módulo nuevo llega por migración junto con sus claves y
 * tiene que verse aunque nadie pase por acá a traducirlo.
 */
const MODULE_LABEL: Record<string, string> = {
  logistics: 'Logística',
  rbac: 'Roles y permisos',
  flows: 'Flujos',
  // 'parts' (Repuestos) no tiene ninguna clave todavía — nace con
  // flows.parts.write en docs/repuestos-y-flujos.md §12 (B2). Adelantada acá
  // para no tener que acordarse de sumarla junto con la primera clave.
  parts: 'Repuestos',
}

export function moduleLabel(module: string): string {
  return MODULE_LABEL[module] ?? module
}

/**
 * Deriva una `key` de rol a partir del nombre visible: minúsculas, sin
 * acentos, separadas por `_`.
 *
 * Es solo una sugerencia editable en el formulario. La clave es **inmutable
 * después de crear** (es lo que empareja la cookie de perspectiva con el rol),
 * así que conviene que quede legible: `asesor_de_logistica`.
 */
export function roleKeyFromName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}
