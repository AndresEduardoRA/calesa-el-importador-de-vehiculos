/**
 * Vocabulario compartido entre los tres orígenes que se publican en
 * `elimportadordevehiculos.com` (China, Oficina y USA).
 *
 * El tipo vive acá —y no en una feature— porque lo produce cada feature (su
 * `lib/web-visibility.ts`, que espeja el `WHERE` de SU vista de `web`) y lo
 * consume la misma UI compartida (`PublishToWebPanel`, `PublishedBadge`). No
 * tiene React adentro a propósito: los `lib/` puros que lo construyen lo
 * importan sin arrastrar componentes al grafo.
 */

/** Una razón, ya redactada en español, de por qué la vitrina hace lo que hace. */
export interface WebVisibilityNote {
  key: string
  label: string
}

/**
 * Qué le pasa a una fila en el sitio público, hoy.
 *
 * Los dos booleanos son distintos y esa distinción es el punto: `published` es
 * la decisión que tomó una persona (`is_public`); `visible` es lo que un
 * anónimo ve de verdad, que además depende del resto del `WHERE` de la vista
 * —fila activa, categoría activa, fase vitrina, interruptor global de
 * `web_settings`—. Marcar algo como público sin que se vea es el caso normal,
 * no un error, y la pantalla tiene que poder decirlo.
 */
export interface WebVisibility {
  /** `is_public` de la fila. */
  published: boolean
  /** `published` **y** ningún bloqueo: lo que ve un visitante anónimo. */
  visible: boolean
  /** Condiciones del `WHERE` de la vista de `web` que hoy NO se cumplen. */
  blockers: WebVisibilityNote[]
  /** Se ve (o se vería), pero así de pobre: sin fotos, sin precio… */
  warnings: WebVisibilityNote[]
  /** Lo que el visitante lee en el lugar del precio. */
  publicPrice: string
}

/**
 * Lo que el panel sabe escribir. Cada origen acepta un subconjunto: Oficina no
 * tiene `public_price_usd` (su precio público es `price_usd`, el mismo que
 * edita el editor de precio de la ficha) y USA hoy sólo expone `is_public`.
 * Como todas las claves son opcionales, una action con un patch más angosto
 * sigue siendo asignable a `onChange` por contravarianza.
 */
export interface PublishPatch {
  is_public?: boolean
  public_highlight?: boolean
  public_price_usd?: number | null
  public_price_note?: string | null
}

export interface PublishResult {
  ok?: boolean
  error?: string
}
