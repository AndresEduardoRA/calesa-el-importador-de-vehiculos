/**
 * Validación pura de `public.web_faqs` — sin I/O, para que
 * `actions/web-faqs-actions.ts` y su test compartan una sola definición de
 * las reglas.
 *
 * La base solo exige que la pregunta no quede en blanco
 * (`web_faqs_q_not_blank_chk`) y que `category` sea uno de los valores de
 * `web_faqs_category_chk`; acá se agrega, por UX, que la respuesta tampoco
 * pueda quedar vacía — el sitio la imprime tal cual, y una respuesta vacía
 * publicaría una pregunta sin contenido.
 */

export const WEB_FAQ_CATEGORIES = [
  { value: 'general', label: 'General' },
  { value: 'usa', label: 'Importación USA' },
  { value: 'china', label: 'Importación China' },
  { value: 'oficina', label: 'Venta en plaza (Oficina)' },
  { value: 'pagos', label: 'Pagos' },
  { value: 'legal', label: 'Legal' },
] as const

export type WebFaqCategory = (typeof WEB_FAQ_CATEGORIES)[number]['value']

export interface WebFaqInput {
  question: string
  answer: string
  category: string
}

export interface WebFaqPayload {
  question: string
  answer: string
  category: WebFaqCategory
}

export type WebFaqValidationResult =
  { ok: true; data: WebFaqPayload } | { ok: false; errors: string[] }

function isWebFaqCategory(value: string): value is WebFaqCategory {
  return WEB_FAQ_CATEGORIES.some((c) => c.value === value)
}

export function validateWebFaqInput(
  input: WebFaqInput,
): WebFaqValidationResult {
  const errors: string[] = []

  const question = input.question.trim()
  if (question === '') {
    errors.push('La pregunta no puede quedar vacía')
  }

  const answer = input.answer.trim()
  if (answer === '') {
    errors.push('La respuesta no puede quedar vacía')
  }

  if (!isWebFaqCategory(input.category)) {
    errors.push('La categoría no es una de las permitidas')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    data: { question, answer, category: input.category as WebFaqCategory },
  }
}
