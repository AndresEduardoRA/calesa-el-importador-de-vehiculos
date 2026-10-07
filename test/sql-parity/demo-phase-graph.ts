import fs from 'node:fs'
import path from 'node:path'

/**
 * El grafo de fases del demo (24 fases, 45 transiciones, 15 requisitos y los 15
 * tipos de documento que citan), como SQL para pegar al principio de una sonda
 * (dentro de su `BEGIN … ROLLBACK`).
 *
 * El seed ya no lo trae —refleja la configuración de producción—, pero la foto
 * congelada `state-transition-matrix.pre-a7.json` y las sondas que nombran fases
 * («En patio», «En aduana», «Reservado») se escribieron sobre él. Ver la
 * cabecera de `fixtures/grafo-fases-demo.sql`.
 */
export function demoPhaseGraphSql(): string {
  return fs.readFileSync(
    path.resolve(import.meta.dirname, 'fixtures/grafo-fases-demo.sql'),
    'utf8',
  )
}
