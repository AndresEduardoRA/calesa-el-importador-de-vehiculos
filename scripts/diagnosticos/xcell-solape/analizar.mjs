/* eslint-disable */
// Script de diagnóstico: imprime con console.log a propósito (README de esta carpeta).
// Uso: node scripts/diagnosticos/xcell-solape/analizar.mjs diag.jsonl [--detalle]
import { readFileSync } from 'node:fs'

const [file, flag] = process.argv.slice(2)
const lines = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
const usa = lines.filter((l) => l.source === 'usa')
const otros = lines.filter((l) => l.source !== 'usa')

const resumen = {
  iteraciones: usa.length,
  fallaTarget: 0,
  otrasSinTitle: {},
  solapes: 0,
  cortas: 0,
  titleAlCargar: {},
  remontajeSinTitle: 0,
  microVentana: {},
  despuesConTitle: 0,
  orden: {},
  titleSetPor: {},
}
const inc = (o, k) => (o[k] = (o[k] ?? 0) + 1)

for (const l of lines) {
  for (const c of l.sinTitle) if (!(l.source === 'usa' && c === 'VALOR TABLA (FOB o MSRP)')) inc(resumen.otrasSinTitle, `${l.source}:${c}`)
  if (l.solapes.length) resumen.solapes++
  if (l.cortas.length) resumen.cortas++
}

const fallos = []
for (const l of usa) {
  const fail = l.sinTitle.includes('VALOR TABLA (FOB o MSRP)')
  if (fail) resumen.fallaTarget++
  const ev = l.log
  const listo = ev.find((e) => e.ev === 'listo')
  inc(resumen.titleAlCargar, String(listo?.s?.title ?? null))
  const enterIdx = ev.map((e) => e.ev).lastIndexOf('enter')
  const tras = ev.slice(enterIdx)
  const remount = tras.find((e) => e.ev === 'children' && e.added.includes('BUTTON'))
  if (remount && remount.title === null) resumen.remontajeSinTitle++
  const mm0Idx = tras.findIndex((e) => e.ev === 'mousemove' && e.x === 0 && e.y === 0)
  const mm0 = tras[mm0Idx]
  const post = mm0Idx >= 0 ? tras.slice(mm0Idx) : []
  const micro = post.find((e) => e.ev === 'mm-micro')
  if (micro) inc(resumen.microVentana, `hover=${micro.hover} trunc=${micro.trunc} title=${micro.title}`)
  const medir = post.find((e) => e.ev === 'medir')
  const ro = post.find((e) => e.ev === 'ro')
  const raf = post.find((e) => e.ev === 'raf-after-mm')
  const tset = post.find((e) => e.ev === 'title-set')
  // ¿Hubo un title-set antes del mousemove (sin hover) tras el Enter?
  const tsetAntes = tras.slice(0, mm0Idx < 0 ? undefined : mm0Idx).find((e) => e.ev === 'title-set')
  if (tsetAntes) inc(resumen.titleSetPor, `antes del mousemove(0,0) inRO=${tsetAntes.inRO}`)
  if (tset) inc(resumen.titleSetPor, `después del mousemove(0,0) inRO=${tset.inRO}`)
  const pos = (e) => (e ? post.indexOf(e) : Infinity)
  const orden = [
    ['medir', pos(medir)],
    ['ro', pos(ro)],
    ['title', pos(tset)],
  ]
    .sort((a, b) => a[1] - b[1])
    .map(([k, p]) => (p === Infinity ? `(sin ${k})` : k))
    .join(' < ')
  inc(resumen.orden, `${fail ? 'FALLA' : 'pasa '} | ${tsetAntes ? 'title antes del mm | ' : ''}${orden}`)
  if (l.despues?.title === 'VALOR TABLA (FOB o MSRP)') resumen.despuesConTitle++
  if (fail) fallos.push({ rep: l.rep, tras, mm0, medir, ro, raf, tset, despues: l.despues })
}

console.log(JSON.stringify(resumen, null, 2))
if (flag === '--detalle') {
  for (const f of fallos.slice(0, 3)) {
    console.log(`\n── fallo rep ${f.rep}`)
    for (const e of f.tras) {
      const { t, ev, ...rest } = e
      console.log(`${String(t).padStart(9)}  ${ev.padEnd(13)} ${JSON.stringify(rest)}`)
    }
    console.log(`  después de 2 frames: ${JSON.stringify(f.despues)}`)
  }
}
