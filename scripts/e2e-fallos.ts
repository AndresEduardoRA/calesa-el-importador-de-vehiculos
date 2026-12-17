// Lo puro del reporter que conserva los artefactos de un e2e que falló (`e2e/soporte/reporter-de-fallos.ts`).

export const CARPETA_DE_FALLOS = 'e2e-fallos'
export const FALLOS_GUARDADOS = 5

// El nombre de la carpeta de una corrida: la fecha y la hora, que ordenan como texto.
export function marcaDeFecha(ahora: Date): string {
  return ahora.toISOString().slice(0, 16).replace('T', '_').replace(':', '-')
}

// Las carpetas que sobran para que queden las `guardados` más nuevas.
export function sobrantes(
  existentes: readonly string[],
  guardados: number,
): string[] {
  return [...existentes]
    .sort()
    .slice(0, Math.max(0, existentes.length - guardados))
}

export interface Inestable {
  archivo: string
  linea: number
  titulo: string
  proyecto: string
}

// Lo que se avisa de las pruebas que pasaron recién al reintentar (`retries: 1` sólo en CI, FLUJO-1): una anotación de GitHub por prueba,
// que se ve en el PR, y un resumen en Markdown para la página de la corrida. Sin inestables, nada.
export function avisoDeInestables(inestables: readonly Inestable[]): {
  anotaciones: string[]
  resumen: string
} {
  if (inestables.length === 0) {
    return { anotaciones: [], resumen: '' }
  }
  const anotaciones = inestables.map(
    (i) =>
      `::warning file=${i.archivo},line=${String(i.linea)},title=e2e inestable::${i.titulo} (${i.proyecto}) pasó recién al reintentar: tiene una causa que buscar`,
  )
  const resumen = [
    `### e2e inestables (${String(inestables.length)})`,
    '',
    'Pasaron recién al reintentar. No ponen el PR en rojo, pero cada una tiene una causa que buscar (`.claude/rules/e2e.md`).',
    '',
    ...inestables.map(
      (i) =>
        `- \`${i.archivo}:${String(i.linea)}\` ${i.titulo} (${i.proyecto})`,
    ),
    '',
  ].join('\n')
  return { anotaciones, resumen }
}

// El archivo, dentro de la carpeta de una corrida que falló, con las pruebas que cayeron (las que no pasaron ni al reintentar): lo lee el
// aviso de la noche (`scripts/flujo/noche.mjs`, con el mismo nombre) para nombrar los specs caídos sin abrir el reporte de Playwright.
export const CAIDOS = 'caidos.txt'

// Una línea por prueba caída, `archivo:línea › título (proyecto)`, sin repetidas y ordenadas. Sin caídas, nada.
export function lineasDeCaidos(caidas: readonly Inestable[]): string {
  const lineas = [
    ...new Set(
      caidas.map(
        (c) => `${c.archivo}:${String(c.linea)} › ${c.titulo} (${c.proyecto})`,
      ),
    ),
  ].sort()
  return lineas.length === 0 ? '' : `${lineas.join('\n')}\n`
}

// Una repetición de un spec que un PR agrega o cambia (`--repeat-each=3 --retries=0`, `scripts/e2e-dirigidos.mjs` › `specsARepetir`).
// `repeticion` cuenta desde 1; `motivo` es el de un salto (`test.skip(cond, 'motivo')`).
export interface Repeticion extends Inestable {
  repeticion: number
  estado: 'pasó' | 'cayó' | 'saltada'
  motivo?: string
}

// El resultado de repetir los specs de un PR: una prueba que cae una sola vez de las `total` es rojo (el reintento de CI la dejaría pasar,
// y el PR llevaría a `main` un e2e intermitente). Una anotación de GitHub por repetición caída, el resumen para la página de la corrida;
// el código de salida lo da Playwright. Las saltadas no fallan: el resumen dice cuáles y por qué.
export function avisoDeRepeticiones(
  repeticiones: readonly Repeticion[],
  total: number,
): { anotaciones: string[]; resumen: string } {
  const donde = (r: Repeticion) =>
    `\`${r.archivo}:${String(r.linea)}\` ${r.titulo} (${r.proyecto})`
  const caidas = repeticiones.filter((r) => r.estado === 'cayó')
  const saltadas = [
    ...new Set(
      repeticiones
        .filter((r) => r.estado === 'saltada')
        .map((r) => `${donde(r)}${r.motivo ? `: ${r.motivo}` : ''}`),
    ),
  ]
  const anotaciones = caidas.map(
    (r) =>
      `::error file=${r.archivo},line=${String(r.linea)},title=e2e intermitente::${r.titulo} (${r.proyecto}) cayó en la repetición ${String(r.repeticion)} de ${String(total)} sin reintentos`,
  )
  const resumen = [
    caidas.length === 0
      ? `Repetidas ${String(total)} veces sin reintentos: ninguna cayó.`
      : `**${String(caidas.length)} repeticiones cayeron** (sin reintentos, un solo fallo es rojo):`,
    '',
    ...caidas.map(
      (r) =>
        `- ${donde(r)}: cayó en la repetición ${String(r.repeticion)} de ${String(total)}`,
    ),
    ...(saltadas.length > 0
      ? ['', 'Saltadas (no cuentan):', ...saltadas.map((s) => `- ${s}`)]
      : []),
    '',
  ].join('\n')
  return { anotaciones, resumen }
}
