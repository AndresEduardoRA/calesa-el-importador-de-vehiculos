import { execFileSync } from 'node:child_process'
import { expect, test, type Page } from '@playwright/test'
import { restoreUsaWaitsOnParts, setAsideUsaWaitsOnParts } from './fixtures/db'
import { CONTENEDOR_DB } from './fixtures/stack'

/**
 * Verificación en vivo de C6 en `/configuracion/flujos` (`docs/flujos-por-origen.md` §3.2, §3.5,
 * §3.7): China entra a las conexiones.
 *
 *  - La **fase de llegada de la unidad**: el bloque «Conexiones» de la pestaña China la elige;
 *    marcar una desmarca la anterior (lo hace `update_china_unit_state`, en una transacción) y
 *    se ve al recargar.
 *  - **Las esperas, en los dos sentidos**: una fase de China espera a una de Repuestos («Qué pide
 *    para entrar» → Espera), y en la pestaña Repuestos —que ahora mira a USA **y** a China, así que
 *    cada opción lleva su flujo— una fase espera a una de China. «Esperan a este flujo…» las ve
 *    desde el otro lado, y el abrazo mortal armado a propósito aparece en «Revisar».
 *  - **Una fase de China esperada no se borra**: el inspector lo anticipa con el motivo, y la base
 *    lo rechaza con un mensaje legible.
 *
 * Fases propias del test (prefijo `E2E C6 Con`), sin ninguna unidad ni repuesto adentro; las
 * fixtures se arman por `psql` dentro del contenedor de la base local (mismo patrón que
 * `fixtures/db.ts`) y se limpian siempre. `workers: 1`, base local; el dueño es el
 * `storageState` por defecto.
 */

const CONTAINER = CONTENEDOR_DB
const PREFIX = 'E2E C6 Con'

function psql(sql: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
    ],
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim()
}

interface Fixture {
  ownerId: string
  /** Dos fases de China de la cadena y dos de Repuestos, todas de prueba. */
  ids: { cAlfa: string; cBeta: string; pAlfa: string; pBeta: string }
  names: { cAlfa: string; cBeta: string; pAlfa: string; pBeta: string }
}

/** Todo lo que un run anterior pudo dejar con el prefijo de C6, por si se cortó. */
function cleanup(): void {
  psql(`
    delete from china_unit_state_requirements where state_id in
      (select id from china_unit_states where name like '${PREFIX}%')
       or wait_part_state_id in (select id from part_states where name like '${PREFIX}%');
    delete from part_state_requirements where state_id in
      (select id from part_states where name like '${PREFIX}%')
       or wait_china_state_id in (select id from china_unit_states where name like '${PREFIX}%');
    delete from audit_logs
     where target_table in ('china_unit_states', 'china_unit_state_requirements',
                            'part_states', 'part_state_requirements')
       and (new_data->>'name' like '%${PREFIX}%' or old_data->>'name' like '%${PREFIX}%');
    delete from part_states where name like '${PREFIX}%';
    delete from china_unit_states where name like '${PREFIX}%';
  `)
  // Las esperas de USA hacia Repuestos que trae el seed (createFixture las aparta).
  restoreUsaWaitsOnParts()
}

function createFixture(): Fixture {
  cleanup()
  // «Esperan a este flujo… (N)» cuenta también la espera de USA hacia Repuestos que trae el
  // seed: el spec parte de «ninguna».
  setAsideUsaWaitsOnParts()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const names = {
    cAlfa: `${PREFIX} CH alfa`,
    cBeta: `${PREFIX} CH beta`,
    pAlfa: `${PREFIX} P alfa`,
    pBeta: `${PREFIX} P beta`,
  }
  const chinaState = (name: string, sort: number, color: string) =>
    psql(`
      insert into china_unit_states (name, sort_order, color, created_by)
      values ('${name}', ${sort}, '${color}', '${ownerId}') returning id`)
  const partState = (name: string, sort: number, color: string) =>
    psql(`
      insert into part_states (name, sort_order, color, created_by)
      values ('${name}', ${sort}, '${color}', '${ownerId}') returning id`)
  const ids = {
    cAlfa: chinaState(names.cAlfa, 9870, '#2563eb'),
    cBeta: chinaState(names.cBeta, 9871, '#16a34a'),
    pAlfa: partState(names.pAlfa, 9870, '#d97706'),
    pBeta: partState(names.pBeta, 9871, '#7c3aed'),
  }
  return { ownerId, ids, names }
}

/** Las fases de China de prueba que hoy cuentan como llegada (a lo sumo una). */
function arrivalPhases(): string[] {
  const out = psql(`
    select name from china_unit_states
     where counts_as_parts_arrival and name like '${PREFIX}%' order by name`)
  return out ? out.split('\n') : []
}

/** Cuántas fases de China cuentan como llegada, de prueba o no (el índice único dice «a lo sumo una»). */
function arrivalPhaseCount(): number {
  return Number(
    psql(
      `select count(*) from china_unit_states where counts_as_parts_arrival`,
    ),
  )
}

interface WaitFacts {
  state: string
  wait: string
  blocking: boolean
}

/** Las esperas de prueba de China hacia Repuestos, y las de Repuestos hacia China. */
function waits(): { china: WaitFacts[]; parts: WaitFacts[] } {
  const rows = (sql: string): WaitFacts[] =>
    JSON.parse(psql(sql) || '[]') as WaitFacts[]
  return {
    china: rows(`
      select coalesce(json_agg(json_build_object('state', s.name, 'wait', p.name, 'blocking', r.is_blocking)
                               order by s.name), '[]')
        from china_unit_state_requirements r
        join china_unit_states s on s.id = r.state_id
        join part_states p on p.id = r.wait_part_state_id
       where r.kind = 'wait' and s.name like '${PREFIX}%'`),
    parts: rows(`
      select coalesce(json_agg(json_build_object('state', s.name, 'wait', c.name, 'blocking', r.is_blocking)
                               order by s.name), '[]')
        from part_state_requirements r
        join part_states s on s.id = r.state_id
        join china_unit_states c on c.id = r.wait_china_state_id
       where r.kind = 'wait' and s.name like '${PREFIX}%'`),
  }
}

/** Una espera de Repuestos hacia China escrita «a mano» (la que ve quien no la armó). */
function insertPartsWaitToChina(
  fx: Fixture,
  stateId: string,
  waitChinaStateId: string,
  blocking: boolean,
): void {
  psql(`insert into part_state_requirements (state_id, kind, wait_china_state_id, is_blocking, created_by)
        values ('${stateId}', 'wait', '${waitChinaStateId}', ${blocking}, '${fx.ownerId}')`)
}

/** Llama a una RPC como el dueño por la API (rol `authenticated`) y devuelve el rechazo, o `null` si pasó. */
function rpcError(call: string): string | null {
  const userId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  try {
    psql(`
      select set_config('request.jwt.claims',
        json_build_object('sub', '${userId}', 'role', 'authenticated')::text, false);
      set role authenticated;
      ${call};
      reset role;
    `)
    return null
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? String(error)
    return /ERROR:\s+(.*)/.exec(stderr)?.[1]?.trim() ?? stderr
  }
}

let fx: Fixture

test.beforeEach(() => {
  fx = createFixture()
})

test.afterEach(() => {
  cleanup()
})

test.afterAll(() => {
  cleanup()
})

function chinaPhase(id: string) {
  return `/configuracion/flujos?flujo=china&fase=${id}`
}

function partsPhase(id: string) {
  return `/configuracion/flujos?flujo=repuestos&fase=${id}`
}

async function openChina(page: Page, phaseId?: string) {
  await page.goto(
    phaseId ? chinaPhase(phaseId) : '/configuracion/flujos?flujo=china',
  )
  await expect(
    page.getByRole('heading', { name: 'El camino de la unidad China' }),
  ).toBeVisible()
}

function conexiones(page: Page) {
  return page.locator('[aria-labelledby="flow-connections-title"]')
}

/** «Qué pide para entrar» → Agregar → Espera → elegir la fase (con el rótulo del selector) → confirmar. */
async function addWait(page: Page, pickerLabel: string, option: string) {
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.getByRole('radio', { name: 'Espera', exact: true }).click()
  await page.getByLabel(pickerLabel).selectOption({ label: option })
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
}

function waitCard(page: Page, text: string) {
  return page.locator('div.rounded-xl', { hasText: text }).last()
}

/** Las esperas pasan por las mismas confirmaciones que un documento: se hace bloquear a propósito. */
async function makeBlocking(page: Page, card: ReturnType<typeof waitCard>) {
  await card.getByRole('button', { name: 'Hacer que bloquee' }).click()
  await page.getByRole('button', { name: 'Sí, que bloquee' }).click()
  await expect(
    card.getByRole('button', { name: 'Pasar a solo avisa' }),
  ).toBeVisible()
}

test('la fase de llegada de la unidad: marcar una desmarca la anterior, se ve al recargar, y «Ninguna» las suelta', async ({
  page,
}) => {
  await openChina(page)
  const block = conexiones(page)
  await expect(
    block.getByText('Fase de llegada de la unidad', { exact: true }),
  ).toBeVisible()
  await expect(block).toContainText(
    'El módulo de repuestos da por llegada la unidad cuando entra a esta fase',
  )

  const picker = page.locator('#flow-arrival-phase')
  await expect(picker).toHaveValue('')
  expect(arrivalPhases()).toEqual([])

  // ── Marcar la primera ──
  await picker.selectOption({ label: fx.names.cAlfa })
  await expect.poll(() => arrivalPhases()).toEqual([fx.names.cAlfa])
  await expect(picker).toHaveValue(fx.ids.cAlfa)
  await expect(block).toContainText(
    'La fecha es la primera vez que una unidad entra a esta fase',
  )

  // ── Marcar otra: desmarca la anterior en la misma operación ──
  await picker.selectOption({ label: fx.names.cBeta })
  await expect.poll(() => arrivalPhases()).toEqual([fx.names.cBeta])
  // El índice único parcial: nunca hay dos a la vez.
  expect(arrivalPhaseCount()).toBe(1)
  await expect(picker).toHaveValue(fx.ids.cBeta)

  // ── Se ve al recargar ──
  await page.reload()
  await expect(page.locator('#flow-arrival-phase')).toHaveValue(fx.ids.cBeta)

  // ── «Ninguna» suelta la que contaba ──
  await page.locator('#flow-arrival-phase').selectOption({ label: 'Ninguna' })
  await expect.poll(() => arrivalPhases()).toEqual([])
  await expect(page.locator('#flow-arrival-phase')).toHaveValue('')
})

test('las esperas entre China y Repuestos, en los dos sentidos, con su etiqueta de flujo, y el abrazo mortal en «Revisar»', async ({
  page,
}) => {
  const { names, ids } = fx

  // ── China → Repuestos: «E2E CH beta» espera a «E2E P alfa» ──
  await openChina(page, ids.cBeta)
  await expect(page.getByRole('heading', { name: names.cBeta })).toBeVisible()
  await addWait(
    page,
    'Fase de Repuestos a la que espera',
    `${names.pAlfa} (Repuestos)`,
  )
  const chinaCard = waitCard(page, `Espera a «${names.pAlfa}» de Repuestos`)
  await expect(chinaCard).toBeVisible()
  await expect(chinaCard.getByText('solo avisa', { exact: true })).toBeVisible()
  expect(waits().china).toEqual([
    { state: names.cBeta, wait: names.pAlfa, blocking: false },
  ])
  await expect(conexiones(page)).toContainText('Este flujo espera a… (1)')
  await expect(conexiones(page)).toContainText(
    `«${names.cBeta}» espera a «${names.pAlfa}» de Repuestos`,
  )
  // Hacerla bloquear dice qué frena: las unidades, hasta que sus repuestos en curso lleguen.
  await chinaCard.getByRole('button', { name: 'Hacer que bloquee' }).click()
  await expect(
    page.getByText(
      `ninguna unidad va a poder entrar a esta fase hasta que sus repuestos en curso lleguen a «${names.pAlfa}» de Repuestos`,
    ),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Sí, que bloquee' }).click()
  await expect(
    chinaCard.getByRole('button', { name: 'Pasar a solo avisa' }),
  ).toBeVisible()
  expect(waits().china[0]?.blocking).toBe(true)

  // ── Repuestos → China: «E2E P alfa» espera a «E2E CH beta» (la pestaña mira a USA y a China) ──
  await page.goto(partsPhase(ids.pAlfa))
  await expect(page.getByRole('heading', { name: names.pAlfa })).toBeVisible()
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.getByRole('radio', { name: 'Espera', exact: true }).click()
  const picker = page.getByLabel('Fase de otro flujo a la que espera')
  // Cada opción lleva su flujo: las de USA y las de China conviven en el mismo selector.
  await expect(
    picker.locator('option', { hasText: `${names.cAlfa} (China)` }),
  ).toHaveCount(1)
  await expect(
    picker.locator('option', { hasText: '(USA)' }).first(),
  ).toBeAttached()
  await picker.selectOption({ label: `${names.cBeta} (China)` })
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  const partsCard = waitCard(page, `Espera a «${names.cBeta}» de China`)
  await expect(partsCard).toBeVisible()
  expect(waits().parts).toEqual([
    { state: names.pAlfa, wait: names.cBeta, blocking: false },
  ])

  // ── «Esperan a este flujo…», desde las dos pestañas ──
  const delRepuestos = conexiones(page)
  await expect(delRepuestos).toContainText('Este flujo espera a… (1)')
  await expect(delRepuestos).toContainText('Esperan a este flujo… (1)')
  await expect(delRepuestos).toContainText(
    `«${names.cBeta}» de China espera a «${names.pAlfa}»`,
  )
  await expect(delRepuestos).toContainText(
    'se editan en la pestaña de China, con flows.china.write',
  )

  await page.goto(chinaPhase(ids.cBeta))
  const delChina = conexiones(page)
  await expect(delChina).toContainText('Esperan a este flujo… (1)')
  await expect(delChina).toContainText(
    `«${names.pAlfa}» de Repuestos espera a «${names.cBeta}»`,
  )
  // La fase de Repuestos sale dos veces —«Este flujo espera a…» y «Esperan a este flujo…», porque
  // las dos se esperan entre sí— y las dos enlazan a la misma fase.
  const toParts = delChina.getByRole('link', {
    name: `«${names.pAlfa}» de Repuestos`,
  })
  await expect(toParts).toHaveCount(2)
  for (const link of await toParts.all()) {
    await expect(link).toHaveAttribute('href', partsPhase(ids.pAlfa))
  }
  // El inspector de la fase de China esperada lo dice.
  await expect(page.getByText('La esperan otras fases')).toBeVisible()

  // ── El abrazo mortal: las dos bloqueando, cada una espera a que la otra ocurra primero ──
  const aviso = `Esperas cruzadas: «${names.cBeta}» (China) espera a «${names.pAlfa}» (Repuestos) y ésa espera a «${names.cBeta}» (China): se frenan entre sí`
  await expect(page.getByText(aviso)).toHaveCount(0)
  await page.goto(partsPhase(ids.pAlfa))
  await makeBlocking(page, waitCard(page, `Espera a «${names.cBeta}» de China`))
  expect(waits().parts[0]?.blocking).toBe(true)
  await expect(page.getByText(aviso)).toBeVisible()
  // El mismo par, mirado desde la pestaña de China.
  await openChina(page, ids.cBeta)
  await expect(page.getByText(aviso)).toBeVisible()

  // Pasarla a «solo avisa» lo deshace.
  await page.goto(partsPhase(ids.pAlfa))
  await waitCard(page, `Espera a «${names.cBeta}» de China`)
    .getByRole('button', { name: 'Pasar a solo avisa' })
    .click()
  await expect(page.getByText(aviso)).toHaveCount(0)
})

test('una fase de China que Repuestos espera no se borra: el inspector lo anticipa con el motivo y la base lo rechaza', async ({
  page,
}) => {
  const { names, ids } = fx
  // «E2E P beta» (Repuestos) espera —bloqueando— a «E2E CH alfa».
  insertPartsWaitToChina(fx, ids.pBeta, ids.cAlfa, true)

  await openChina(page, ids.cAlfa)
  await expect(page.getByRole('heading', { name: names.cAlfa })).toBeVisible()
  await expect(page.getByText('La esperan otras fases')).toBeVisible()
  await expect(
    page.getByText('No se puede borrar', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Borrar fase' })).toHaveCount(0)

  // «Jubilar en su lugar» repite el motivo con el número y los nombres concretos.
  await page.getByRole('button', { name: 'Jubilar en su lugar' }).click()
  await expect(
    page.getByText(
      `No se puede borrar «${names.cAlfa}»: La espera 1 fase de Repuestos («${names.pBeta}»)`,
    ),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar' }).click()

  // Y la base lo rechaza con un mensaje legible (no una violación de clave foránea cruda).
  expect(
    rpcError(`select public.delete_china_unit_state('${ids.cAlfa}'::uuid)`),
  ).toBe(
    `No se puede borrar «${names.cAlfa}»: la fase «${names.pBeta}» del flujo Repuestos espera a ésta. Quitá esa espera o jubilá esta fase.`,
  )
  expect(
    psql(`select count(*) from china_unit_states where id = '${ids.cAlfa}'`),
  ).toBe('1')

  // Sin la espera, la fase se borra.
  psql(
    `delete from part_state_requirements where wait_china_state_id = '${ids.cAlfa}'`,
  )
  await page.reload()
  await expect(page.getByText('La esperan otras fases')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Borrar fase' })).toBeVisible()
})
