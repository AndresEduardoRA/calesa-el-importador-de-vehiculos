import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import {
  enMantenimiento,
  FECHA,
  integradas,
  nuevos,
  terminar,
  TRES,
} from './prueba/cierre'
import { TIEMPO } from './prueba/escenario'

// Al integrarse el cierre de la tanda, justo después de podar los transcriptos, el orquestador llama a scripts/flujo/limpiar-tanda.sh de
// la principal con el comienzo de la tanda y manda su total al aviso «Tanda cerrada» (cierre-tanda.sh › limpiar_tanda). El guion mismo,
// en scripts/flujo/limpiar-tanda.test.ts.

it(
  'al integrarse el cierre › después de podar llama a limpiar-tanda.sh con el comienzo de la tanda y avisa su total',
  () => {
    const t = enMantenimiento()
    // El guion de la principal, de juguete: anota con qué lo llamaron y dice su total.
    mkdirSync(join(t.repo, 'scripts/flujo'), { recursive: true })
    writeFileSync(
      join(t.repo, 'scripts/flujo/limpiar-tanda.sh'),
      `#!/usr/bin/env bash\necho "$ORQ_DATOS|$*" >"${join(t.repo, 'llamada.txt')}"\necho '  ✓ borrado 1KiB · algo'\necho 'limpiar-tanda: liberé 1.0KiB en 1 cosas'\n`,
    )
    integradas(t, TRES)
    t.orq('espejo')
    terminar(t, 'success')
    t.orq('espejo')
    const n = nuevos(t)[0]!.number
    t.ponerEst(`T${n}`, 'estado', 'esperando_ci')
    t.ponerEst(`T${n}`, 'pr', '50')
    t.cambiarGh((g) => {
      g.issues[n]!.state = 'closed'
      g.prs['Cuenta/tienda-app'] = [
        { number: 50, rama: `chore/cerrar-tanda-${FECHA}`, estado: 'MERGED' },
      ]
    })
    t.orq('espejo')
    expect(t.est(`T${n}`, 'estado')).toBe('integrado')
    expect(readFileSync(join(t.repo, 'llamada.txt'), 'utf8').trim()).toBe(
      `${t.datos}|--antes 1`,
    )
    const log = t.log()
    expect(log).toContain('limpieza:   ✓ borrado 1KiB · algo')
    expect(log).toContain(
      'AVISO · Tanda cerrada · limpiar-tanda: liberé 1.0KiB en 1 cosas',
    )
    expect(log.indexOf('tanda cerrada: podé')).toBeLessThan(
      log.indexOf('limpieza:'),
    )
  },
  TIEMPO,
)

it(
  'sin el guion en la principal lo dice y sigue: la tanda siguiente cuenta desde ahora igual',
  () => {
    const t = enMantenimiento()
    integradas(t, TRES)
    t.orq('espejo')
    terminar(t, 'success')
    t.orq('espejo')
    const n = nuevos(t)[0]!.number
    t.ponerEst(`T${n}`, 'estado', 'esperando_ci')
    t.ponerEst(`T${n}`, 'pr', '50')
    t.cambiarGh((g) => {
      g.issues[n]!.state = 'closed'
      g.prs['Cuenta/tienda-app'] = [
        { number: 50, rama: `chore/cerrar-tanda-${FECHA}`, estado: 'MERGED' },
      ]
    })
    t.orq('espejo')
    expect(t.log()).toContain('aún no trae scripts/flujo/limpiar-tanda.sh')
    expect(Number(t.est('.', '.cierre-desde'))).toBeGreaterThan(1)
  },
  TIEMPO,
)
