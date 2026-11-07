/**
 * Detector de fugas para los specs de e2e: qué datos internos de una ficha no pueden llegar a una pantalla, a un
 * texto o a una respuesta de red que ve el cliente.
 *
 * Un monto se busca como VALOR, no como subcadena: los dígitos de un UUID, de un hash o de un número más largo
 * no son una fuga (la subcadena `47531` aparecía en el final de `quote:a9cef840-…-4538cb347531` y rompía el spec
 * sin que nada hubiera viajado). El detector es correcto para cualquier monto: no depende de los valores sembrados.
 */

export interface LeakSpec {
  /** Cadenas que no pueden aparecer, tal cual (subcadena). */
  literals: readonly string[]
  /** Montos que no pueden viajar como valor. */
  amounts: readonly number[]
}

function group(n: number, sep: string): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep)
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Cómo se escribe un monto: sin formato, `47,531` y `47.531`. El separador de miles se prohíbe como continuación. */
function forms(n: number): { text: string; re: RegExp }[] {
  const out = [{ text: String(n), re: tokenRe(String(n), null) }]
  if (Math.abs(n) >= 1000) {
    for (const sep of [',', '.']) {
      const text = group(n, sep)
      out.push({ text, re: tokenRe(text, sep) })
    }
  }
  return out
}

/**
 * `text` como token propio: sin letra, dígito, `_` ni `-` pegado delante (un hex o un UUID), ni un separador de miles
 * delante de un formateado; y sin letra, dígito, `_`, `-`+alfanumérico, ni otro grupo de miles detrás (un número
 * más largo). Un decimal detrás (`47531.5`, `47,531.00`) sigue siendo el monto.
 */
function tokenRe(text: string, sep: string | null): RegExp {
  const before = sep === null ? '[0-9A-Za-z_-]' : '[0-9A-Za-z_,.-]'
  const more = sep === null ? '' : `|${escape(sep)}\\d`
  return new RegExp(
    `(?<!${before})${escape(text)}(?![0-9A-Za-z_]|-[0-9A-Za-z]${more})`,
  )
}

export function findLeaks(text: string, spec: LeakSpec): string[] {
  const found = spec.literals.filter((s) => text.includes(s))
  for (const n of spec.amounts) {
    for (const f of forms(n)) {
      if (f.re.test(text)) {
        found.push(f.text)
      }
    }
  }
  return found
}
