# Diagnóstico de `xcell-solape` a 390 px

Herramientas con las que se midió el flake «`usa: VALOR TABLA (FOB o MSRP)` recortado sin title»
(`docs/DECISIONES.md`, 2026-10-31). No las corre ninguna suite: se guardan para no rehacerlas si
reaparece.

- `zz-xcell-diag.spec.ts` — copia de los pasos de `e2e/xcell-solape.spec.ts` (390 px) con
  instrumentación que sólo observa (`ResizeObserver`, `setAttribute('title')`, mutaciones,
  `mousemove`, `rAF`). Escribe una línea JSON por origen y corrida. Reproduce la prueba **de
  antes** del arreglo: `abrir()` no espera los dos frames, a propósito.
- `analizar.mjs` — resumen: cuántas corridas fallan, en qué orden caen `medir()`, el
  `ResizeObserver` y el `title`, y con `--detalle` la línea de tiempo de los primeros fallos.
- `tiempos.mjs` — distribución de commit→`mousemove(0,0)`→próximo frame→`medir()`, separada en
  pasa/falla.

## Cómo se corre

Playwright sólo busca specs en `e2e/`: se copia ahí el tiempo que dure la medición y se borra
después (empieza con `zz-` para quedar al final).

```sh
cp scripts/diagnosticos/xcell-solape/zz-xcell-diag.spec.ts e2e/
DIAG_OUT=/ruta/diag.jsonl pnpm test:e2e e2e/zz-xcell-diag.spec.ts --repeat-each=200 > diag.log
node scripts/diagnosticos/xcell-solape/analizar.mjs /ruta/diag.jsonl --detalle
node scripts/diagnosticos/xcell-solape/tiempos.mjs /ruta/diag.jsonl
rm e2e/zz-xcell-diag.spec.ts
```

Variables: `DIAG_OUT` (por defecto `/tmp/zz-xcell-diag.jsonl`; se agrega, no se pisa),
`DIAG_CPU=4` (frena la CPU por CDP), `DIAG_FONT_DELAY=1500` (demora las fuentes, en ms).
