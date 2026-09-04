/**
 * Valida el nombre de una plantilla antes de guardarlo, para nunca dejar
 * pasar el `CHECK` crudo de Postgres (`share_templates_name_not_empty`) como
 * mensaje de error.
 *
 * @returns `null` si el nombre es válido; si no, el mensaje legible.
 */
export function validateTemplateName(name: string): string | null {
  return name.trim() === '' ? 'El nombre es obligatorio' : null
}
