/**
 * gen-sql-snapshot — congela el catálogo de Postgres para los tests de
 * `sql-parity`.
 *
 * QUÉ HACE. Lee del catálogo (`pg_proc`, `pg_policies`, `pg_trigger`,
 * `information_schema.column_privileges`) los objetos que nombra
 * `test/sql-parity/manifest.ts` y los escribe en
 * `test/sql-parity/schema-snapshot.json`, junto con el sha256 de
 * `supabase/migrations/*.sql`. Además corre la sonda de la papelera
 * (`test/sql-parity/trash-probe.ts`): siembra fixtures y los manda a la
 * papelera dentro de un `BEGIN … ROLLBACK`, así que no deja nada escrito.
 *
 * POR QUÉ EXISTE. Los tests de paridad tienen que correr sin base —en cualquier
 * máquina, sin docker— y **sin skipearse**: un test que se skipea en silencio es
 * una red que no existe. El snapshot es lo que les permite las dos cosas. El
 * digest de las migraciones es lo que impide que se quede viejo: si no coincide
 * con el disco, `snapshot-freshness.test.ts` falla en rojo. Ver la cabecera de
 * `test/sql-parity/catalog.ts` para el razonamiento completo.
 *
 * CUÁNDO CORRERLO. Junto con `pnpm gen:types`, tras cualquier cambio de schema
 * (ver «Tras un cambio de schema» en CLAUDE.md). La salida es determinista para
 * una misma base: regenerar sin cambios deja `git diff` vacío. Por eso el script
 * de npm le pasa `prettier --write` al JSON —igual que `gen:types` al
 * `database.generated.ts`—: sin eso lo formatearía el pre-commit y cada
 * regeneración mostraría un diff que no es un cambio de schema.
 *
 * Uso:  pnpm gen:sql-snapshot
 */
import fs from 'node:fs'

import { buildSnapshot } from '../test/sql-parity/build-snapshot'
import { SNAPSHOT_PATH } from '../test/sql-parity/catalog'

function main(): void {
  const snapshot = buildSnapshot()
  fs.writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`)
  const definers = Object.values(snapshot.trashReaders).filter(
    (r) => r.securityDefiner,
  ).length
  console.warn(
    `✓ ${SNAPSHOT_PATH}\n  ${Object.keys(snapshot.functions).length} funciones · ${Object.keys(snapshot.policies).length} policies · ${Object.keys(snapshot.triggers).length} triggers · ${Object.keys(snapshot.checkConstraints).length} checks · ${Object.keys(snapshot.columnUpdateGrants).length} grants · ${Object.keys(snapshot.probes).length} sondas · ${Object.keys(snapshot.viewColumnUsage).length} vistas\n  papelera: ${Object.keys(snapshot.trashProbe.views).length} vistas de web sondeadas · ${Object.keys(snapshot.trashReaders).length} funciones lectoras (${definers} DEFINER)\n  ${snapshot.migrationsDigest}`,
  )
}

main()
