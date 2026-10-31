/* eslint-disable */
// Script de diagnóstico: imprime con console.log a propósito (README de esta carpeta).
// Uso: node scripts/diagnosticos/xcell-solape/tiempos.mjs diag.jsonl
// Por iteración de `usa`: commit→mousemove(0,0), mousemove→próximo frame, mousemove→medir().
import { readFileSync } from 'node:fs'
const rows = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.source === 'usa')
const out = { pasa: [], falla: [] }
for (const l of rows) {
  const ev = l.log
  const ie = ev.map((e) => e.ev).lastIndexOf('enter')
  const tras = ev.slice(ie)
  const commit = tras.find((e) => e.ev === 'var')
  const im = tras.findIndex((e) => e.ev === 'mousemove' && e.x === 0 && e.y === 0)
  const mm = tras[im]
  const roHover = tras.slice(0, im).find((e) => e.ev === 'ro')
  const raf = tras.slice(im).find((e) => e.ev === 'raf-after-mm')
  const medir = tras.slice(im).find((e) => e.ev === 'medir')
  const fail = l.sinTitle.includes('VALOR TABLA (FOB o MSRP)')
  out[fail ? 'falla' : 'pasa'].push({
    frameEntreCommitYmm: !!roHover,
    commit_mm: +(mm.t - commit.t).toFixed(1),
    mm_frame: +(raf.t - mm.t).toFixed(1),
    mm_medir: +(medir.t - mm.t).toFixed(1),
  })
}
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }
for (const k of ['pasa', 'falla']) {
  const a = out[k]
  if (!a.length) continue
  const f = (key) => `min ${Math.min(...a.map((x) => x[key]))} p50 ${pct(a.map((x) => x[key]), 0.5)} max ${Math.max(...a.map((x) => x[key]))}`
  console.log(`${k}: n=${a.length} · hubo frame (RO con hover) entre el commit y el mousemove: ${a.filter((x) => x.frameEntreCommitYmm).length}`)
  console.log(`   commit→mousemove ${f('commit_mm')}`)
  console.log(`   mousemove→próximo frame ${f('mm_frame')}`)
  console.log(`   mousemove→medir ${f('mm_medir')}`)
  console.log(`   medir antes del frame: ${a.filter((x) => x.mm_medir < x.mm_frame).length}`)
}
