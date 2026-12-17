#!/usr/bin/env node
// Un choque de un .md donde un lado reescribió líneas (sin-sesion.sh › `unir_un_choque`): las líneas de main y, sumadas, las líneas
// nuevas de la rama (las que no están en la base ni en main), cada una tras la línea de la rama que la precedía.
// Uso: unir-con-main.mjs <base> <nuestro (la rama)> <suyo (main)>; imprime el resultado.
import { readFileSync } from 'node:fs'

const lineas = (f) => {
  const t = readFileSync(f, 'utf8')
  return t === '' ? [] : t.replace(/\n$/, '').split('\n')
}
const [base, rama, main] = process.argv.slice(2).map(lineas)

// Los índices de `b` (la rama) que sobreviven de `a` (la base), por LCS: el resto son líneas suyas.
function conservadas(a, b) {
  const t = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0),
  )
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      t[i][j] =
        a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
    }
  }
  const quedan = new Set()
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) {
      quedan.add(j)
      i++
      j++
    } else if (t[i + 1][j] >= t[i][j + 1]) {
      i++
    } else {
      j++
    }
  }
  return quedan
}
const quedan = conservadas(base, rama)
const enMain = new Set(main)
const esDeMain = (j) => quedan.has(j) || enMain.has(rama[j])
// Cada tramo de líneas nuevas de la rama va antes de la línea de main que la seguía (si era una línea con texto de main), o tras la
// que la precedía, o al final: así queda junto a lo que reescribía. Una línea que ya está en main no se duplica.
const antes = new Map()
const despues = new Map()
const poner = (mapa, k, ls) => mapa.set(k, [...(mapa.get(k) ?? []), ...ls])
let ancla = -1
let desde = 0
let j = 0
while (j < rama.length) {
  if (esDeMain(j)) {
    if (rama[j] !== '') {
      const k = main.indexOf(rama[j], desde)
      if (k >= 0) {
        ancla = k
        desde = k + 1
      }
    }
    j++
    continue
  }
  let fin = j
  while (fin < rama.length && !esDeMain(fin)) {
    fin++
  }
  const tramo = rama.slice(j, fin)
  while (tramo.length && tramo.at(-1) === '') {
    tramo.pop()
  }
  if (tramo.length) {
    const sig = rama[fin]
    const k = sig !== undefined && sig !== '' ? main.indexOf(sig, desde) : -1
    if (k >= 0) {
      poner(antes, k, tramo)
    } else {
      poner(despues, ancla, tramo)
    }
  }
  j = fin
}
const fuera = []
main.forEach((l, i) => {
  if (antes.has(i)) {
    fuera.push(...antes.get(i))
  }
  fuera.push(l)
  if (despues.has(i)) {
    fuera.push(...despues.get(i))
  }
})
if (despues.has(-1)) {
  fuera.push(...despues.get(-1))
}
process.stdout.write(`${fuera.join('\n')}\n`)
