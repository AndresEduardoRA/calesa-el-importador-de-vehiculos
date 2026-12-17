#!/usr/bin/env node
// Une un choque de topes sin abrir una sesión (sin-sesion.sh › `poner_al_dia_sin_sesion`): `e2e/soporte/presupuestos.ts` y las cifras de
// `docs/RENDIMIENTO.md`, donde dos PR suben el mismo tope y cada uno anota su medida. Un bloque en choque se une sólo si los dos lados
// tienen las mismas líneas salvo en los números; entonces va la línea de main (el comentario y la medida) con el mayor de los topes.
// Cualquier otra diferencia, o un tope que un lado baja respecto a la base, no se une: va la sesión.
//
// Uso: unir-topes.mjs <archivo> <base> <nuestro> <suyo>   (el nombre decide qué es un tope; «nuestro» = la rama, «suyo» = main)
// Imprime el archivo unido y sale 0; si no se une, escribe el motivo en stderr y sale 1.
import { spawnSync } from 'node:child_process'

const [archivo, base, nuestro, suyo] = process.argv.slice(2)
const NUMERO = /\d+(?:[.,]\d+)*/g

// Un tope por línea según el archivo: un `'/ruta': 560,` o un `export const X = 138` en el .ts; el segundo número de «medido / tope» en el .md.
const REGLAS_TS = [
  /^(\s*(?:'[^']+'|\w+)\s*:\s*)(\d+)(?=,?\s*$)/,
  /^(export const \w+ = )(\d+)(?=\s*$)/,
]
const REGLA_MD = /(\d[\d.,]*) \/ (\d[\d.,]*)/g

/** @returns {string[]} los textos de los topes de una línea, en orden */
export function topesDe(linea, nombre) {
  if (nombre.endsWith('.ts')) {
    for (const r of REGLAS_TS) {
      const m = r.exec(linea)
      if (m?.[2]) {
        return [m[2]]
      }
    }
    return []
  }
  return [...linea.matchAll(REGLA_MD)].map((m) => m[2] ?? '')
}

export const valor = (t) =>
  Number(t.replace(/\.(?=\d{3}(?!\d))/g, '').replace(',', '.'))
const esqueleto = (l) => l.replace(NUMERO, '#')

/** Sustituye el k-ésimo tope de la línea por `texto`. */
function ponerTope(linea, nombre, k, texto) {
  if (nombre.endsWith('.ts')) {
    return linea.replace(/(\d+)(,?\s*)$/, (_, __, resto) => texto + resto)
  }
  let i = -1
  return linea.replace(REGLA_MD, (todo, medida) =>
    ++i === k ? `${medida} / ${texto}` : todo,
  )
}

/**
 * Une un bloque en choque. Devuelve las líneas unidas o `{ motivo }`.
 * @param {string[]} o lo de la rama · @param {string[]} b la base · @param {string[]} h lo de main
 */
export function unirBloque(o, b, h, nombre) {
  if (o.length !== h.length || b.length !== o.length) {
    return { motivo: 'los dos lados no cambian las mismas líneas' }
  }
  const salida = []
  for (let i = 0; i < o.length; i++) {
    const [lo, lb, lh] = [o[i] ?? '', b[i] ?? '', h[i] ?? '']
    if (esqueleto(lo) !== esqueleto(lh) || esqueleto(lb) !== esqueleto(lh)) {
      return { motivo: 'un lado cambió algo más que números' }
    }
    const [to, tb, th] = [
      topesDe(lo, nombre),
      topesDe(lb, nombre),
      topesDe(lh, nombre),
    ]
    if (to.length !== th.length || tb.length !== th.length) {
      return { motivo: 'un lado cambió algo más que números' }
    }
    let linea = lh
    for (let k = 0; k < th.length; k++) {
      const [vo, vb, vh] = [
        valor(to[k] ?? ''),
        valor(tb[k] ?? ''),
        valor(th[k] ?? ''),
      ]
      if (vo < vb || vh < vb) {
        return {
          motivo: `un tope baja (${tb[k]} → ${vo < vb ? to[k] : th[k]})`,
        }
      }
      if (vo > vh) {
        linea = ponerTope(linea, nombre, k, to[k] ?? '')
      }
    }
    salida.push(linea)
  }
  return salida
}

/** Une el archivo entero a partir de la salida de `git merge-file -p --diff3`; devuelve el texto o `{ motivo }`. */
export function unirArchivo(nombre, salida) {
  const lineas = salida.split('\n')
  const final = []
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i] ?? ''
    if (!l.startsWith('<<<<<<< ')) {
      final.push(l)
      continue
    }
    const partes = { o: [], b: [], h: [] }
    let en = 'o'
    for (i++; i < lineas.length; i++) {
      const c = lineas[i] ?? ''
      if (c.startsWith('||||||| ')) {
        en = 'b'
      } else if (c === '=======') {
        en = 'h'
      } else if (c.startsWith('>>>>>>> ')) {
        break
      } else {
        partes[en].push(c)
      }
    }
    const r = unirBloque(partes.o, partes.b, partes.h, nombre)
    if ('motivo' in r) {
      return r
    }
    final.push(...r)
  }
  return final.join('\n')
}

function main() {
  const m = spawnSync(
    'git',
    ['merge-file', '-p', '--diff3', nuestro, base, suyo],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  )
  const r =
    m.status === null || m.status >= 128
      ? { motivo: 'git merge-file falló' }
      : unirArchivo(archivo, m.stdout)
  if (typeof r !== 'string') {
    process.stderr.write(`${r.motivo}\n`)
    process.exit(1)
  }
  process.stdout.write(r)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main()
}
