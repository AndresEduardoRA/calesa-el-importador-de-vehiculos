/**
 * Huella canónica de un borrador (docs/rediseno/plantillas-tarjeta-plan.md,
 * decisión 4, §7.c): sha256 sobre la definición serializada con las claves
 * ordenadas — no depende del orden en que `jsonb` las devuelva. El cliente la
 * calcula sobre el borrador que bajó del servidor; la action, sobre el que lee
 * al guardar; si difieren, otra pestaña lo cambió entremedio.
 *
 * `crypto.subtle` (Web Crypto), no `node:crypto`: corre tanto en el browser
 * (el cliente) como en la Server Action (Node ≥19 lo expone global) —mismo
 * criterio que `sha256Hex` de `@/lib/images/uploads`, que además es el
 * precedente de nombrar así una función de hash de contenido en este repo.
 */

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize)
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0),
    )
    const out: Record<string, unknown> = {}
    for (const [key, v] of entries) {
      out[key] = canonicalize(v)
    }
    return out
  }
  return value
}

export async function draftDigest(definition: unknown): Promise<string> {
  const json = JSON.stringify(canonicalize(definition))
  const bytes = new TextEncoder().encode(json)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
