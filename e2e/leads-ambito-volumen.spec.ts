import { execFileSync } from 'node:child_process'
import { expect, test, type Page } from '@playwright/test'
import { loginAs } from './fixtures/login'
import { CONTENEDOR_DB } from './fixtures/stack'

/**
 * Regresión del 2026-10-12 (`docs/DECISIONES.md`): un admin con 628 leads y «solo los míos»
 * veía «Sin leads». El ámbito del asesor viajaba como `.in('id', <todos sus ids>)`: la URL
 * medía ~24,5 KB, el gateway respondía 400 y el listado, que no miraba el `error`, pintaba el
 * estado vacío. El tablero de oportunidades tenía el mismo patrón (`lead_id.in.(…)`).
 *
 * Ahora el ámbito es un predicado de tamaño fijo. Con 700 leads la pantalla tiene que:
 *  - mostrar el listado y el contador «N de 700», y cargar los lotes siguientes hasta el final
 *    (el último lote pide un offset más allá del total: PGRST103 no es un fallo);
 *  - combinar el ámbito con otro filtro `or` (el «frío») sin ampliar ni recortar de más;
 *  - no mostrar leads ajenos, y mostrar los que creó aunque su acceso (`lead_advisors`) esté
 *    revocado.
 *
 * Los conteos esperados salen de un SELECT por psql, no de constantes: lo que se comprueba es
 * que la app y la base digan lo mismo.
 */

test.use({ storageState: { cookies: [], origins: [] } })

const PREFIX = 'E2E AMBITO'
const ADVISOR = 'asesor2@importadora.bo'
const OTHER_ADVISOR = 'asesor3@importadora.bo'
const ADMIN = 'admin2@importadora.bo'

/** Leads creados por el asesor + los que le comparten (3) = 700 visibles. */
const ADVISOR_CREATED = 697
const ADVISOR_SHARED = 3
const ADVISOR_TOTAL = ADVISOR_CREATED + ADVISOR_SHARED
const ADMIN_CREATED = 700
const OTHER_CREATED = 30

function psql(sql: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTENEDOR_DB,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
      '-c',
      sql,
    ],
    { encoding: 'utf8' },
  ).trim()
}

function uid(email: string): string {
  return psql(`select id from profiles where email = '${email}'`)
}

/** Predicado «es mío» tal como lo dice la política `leads: leer`, sin el bypass de admin. */
function ownedSql(userId: string): string {
  return `(l.created_by = '${userId}' or exists (
    select 1 from lead_advisors la
     where la.lead_id = l.id and la.advisor_id = '${userId}' and la.revoked_at is null))`
}

const COLD_SQL = `(l.last_follow_up_at is null or l.last_follow_up_at <= now() - interval '30 days')`

function expectedLeads(email: string, cold = false): number {
  return Number(
    psql(`select count(*) from leads l
           where l.deleted_at is null and ${ownedSql(uid(email))}
             ${cold ? `and ${COLD_SQL}` : ''}`),
  )
}

/** Oportunidades del embudo por defecto de la persona que su ámbito deja ver. */
function expectedBoard(email: string, cold = false): number {
  const id = uid(email)
  return Number(
    psql(`select count(*) from opportunities o
            join leads l on l.id = o.lead_id
           where o.pipeline_id = (select id from pipelines where owner_id = '${id}' and is_default limit 1)
             and o.status in ('open', 'won', 'lost')
             and o.deleted_at is null and l.deleted_at is null
             and (o.advisor_id = '${id}' or ${ownedSql(id)})
             ${cold ? `and ${COLD_SQL}` : ''}`),
  )
}

function cleanup(): void {
  psql(`delete from leads where full_name like '${PREFIX}%'`)
}

function bulkLeads(label: string, email: string, count: number): void {
  // Un tercio sin seguimiento, un tercio viejo y un tercio reciente: el «frío» (30 días) tiene
  // que dejar pasar a los dos primeros y cortar al último, lejos del borde.
  psql(`
    insert into leads (full_name, primary_phone, created_by, last_follow_up_at)
    select '${PREFIX} ${label} ' || lpad(g::text, 4, '0'),
           '+59${label === 'asesor' ? '1' : label === 'admin' ? '2' : '3'}' || lpad(g::text, 7, '0'),
           p.id,
           case g % 3
             when 0 then null
             when 1 then now() - interval '90 days'
             else now() - interval '2 days'
           end
      from generate_series(1, ${count}) g, profiles p
     where p.email = '${email}'`)
}

test.beforeAll(() => {
  cleanup()
  const advisor = uid(ADVISOR)
  const other = uid(OTHER_ADVISOR)

  bulkLeads('asesor', ADVISOR, ADVISOR_CREATED)
  bulkLeads('admin', ADMIN, ADMIN_CREATED)
  bulkLeads('ajeno', OTHER_ADVISOR, OTHER_CREATED)

  // Tres leads de otra persona compartidos con el asesor: entran por `lead_advisors`, no por
  // `created_by`. Uno más con su acceso revocado: NO tiene que verse.
  psql(`
    with shared as (
      select id, row_number() over (order by full_name) as n
        from leads where full_name like '${PREFIX} ajeno%' and created_by = '${other}'
    )
    insert into lead_advisors (lead_id, advisor_id, access_type, shared_by, revoked_at)
    select id, '${advisor}', 'shared', '${other}',
           case when n = ${ADVISOR_SHARED + 1} then now() end
      from shared where n <= ${ADVISOR_SHARED + 1}`)

  // Un lead que el asesor creó y cuyo acceso quedó revocado: sigue siendo suyo (`created_by`).
  psql(`
    update lead_advisors set revoked_at = now()
     where advisor_id = '${advisor}'
       and lead_id = (select id from leads where full_name = '${PREFIX} asesor 0001')`)

  // Una oportunidad de un lead suyo asignada a otra persona: en su embudo, sólo se llega a ella
  // por el lead (la segunda lectura del tablero), no por `advisor_id`.
  psql(`
    update opportunities set advisor_id = '${other}'
     where lead_id = (select id from leads where full_name = '${PREFIX} asesor 0002')`)
})

test.afterAll(() => {
  cleanup()
})

/** El contador «N de M» del pie de la lista (el mismo texto vive también en el panel de filtros). */
function counter(page: Page, text: string) {
  return page.getByRole('main').getByText(text, { exact: true })
}

/** Baja hasta el final con scroll real: cada lote lo pide el centinela, no un botón. */
async function loadAll(page: Page, total: number): Promise<void> {
  const footer = page.getByRole('main').getByText(/^\d+ de \d+$/)
  await expect
    .poll(
      async () => {
        await page.evaluate(() =>
          window.scrollTo(0, document.documentElement.scrollHeight),
        )
        return footer.first().textContent()
      },
      { timeout: 150_000, intervals: [250] },
    )
    .toBe(`${total} de ${total}`)
  await expect(page.getByText('No se pudieron cargar más leads.')).toHaveCount(
    0,
  )
}

async function leadNames(page: Page): Promise<string[]> {
  return page
    .locator('[data-lead-id]')
    .evaluateAll((els) => els.map((el) => el.textContent ?? ''))
}

test('asesor con 700 leads: el listado muestra el total y carga los lotes hasta el final', async ({
  page,
}) => {
  test.setTimeout(240_000)
  expect(expectedLeads(ADVISOR)).toBe(ADVISOR_TOTAL)

  await loginAs(page, ADVISOR)
  await page.goto('/leads')
  await expect(page.getByText('Sin leads')).toHaveCount(0)
  await expect(counter(page, `50 de ${ADVISOR_TOTAL}`)).toBeVisible()

  await loadAll(page, ADVISOR_TOTAL)

  const ids = await page
    .locator('[data-lead-id]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-lead-id')))
  expect(new Set(ids).size).toBe(ADVISOR_TOTAL)

  const names = (await leadNames(page)).join('\n')
  // No ve los de otra persona…
  expect(names).not.toContain(`${PREFIX} admin`)
  // …ni el lead compartido cuyo acceso fue revocado (el 4.º del reparto, ver `beforeAll`)…
  const hidden = psql(`
    select l.full_name from leads l
      join lead_advisors la on la.lead_id = l.id
     where la.advisor_id = '${uid(ADVISOR)}' and la.revoked_at is not null
       and l.created_by = '${uid(OTHER_ADVISOR)}' limit 1`)
  expect(hidden).toContain(`${PREFIX} ajeno`)
  expect(names).not.toContain(hidden)
  // …pero sí el que creó y cuyo acceso quedó revocado.
  expect(names).toContain(`${PREFIX} asesor 0001`)
})

test('admin con 700 leads y «solo los míos»: ve los suyos, no el universo', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await loginAs(page, ADMIN)

  await page.goto('/leads?solo_mios=1')
  await expect(page.getByText('Sin leads')).toHaveCount(0)
  await expect(counter(page, `50 de ${ADMIN_CREATED}`)).toBeVisible()
  await loadAll(page, ADMIN_CREATED)
  expect((await leadNames(page)).join('\n')).not.toContain(`${PREFIX} asesor`)

  // Sin «solo los míos» el admin no se acota: ve todo lo que hay en la base.
  const all = Number(
    psql(`select count(*) from leads where deleted_at is null`),
  )
  await page.goto('/leads')
  await expect(counter(page, `50 de ${all}`)).toBeVisible()
})

test('ámbito + «frío» a la vez: dos `or` en la misma consulta se combinan con AND', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const advisorCold = expectedLeads(ADVISOR, true)
  const adminCold = expectedLeads(ADMIN, true)
  // El filtro tiene que recortar de verdad (si no, el test no prueba nada).
  expect(advisorCold).toBeGreaterThan(0)
  expect(advisorCold).toBeLessThan(ADVISOR_TOTAL)

  await loginAs(page, ADVISOR)
  await page.goto('/leads?frio=30')
  await expect(counter(page, `50 de ${advisorCold}`)).toBeVisible()
  await loadAll(page, advisorCold)

  await page.context().clearCookies()
  await loginAs(page, ADMIN)
  await page.goto('/leads?solo_mios=1&frio=30')
  await expect(counter(page, `50 de ${adminCold}`)).toBeVisible()
  await loadAll(page, adminCold)
})

test('tablero de oportunidades: el asesor ve las suyas y las de sus leads', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const advisorBoard = expectedBoard(ADVISOR)
  // La asignada a otra persona se suma por la segunda lectura: sin ella serían una menos.
  expect(advisorBoard).toBeGreaterThanOrEqual(ADVISOR_CREATED)

  await loginAs(page, ADVISOR)
  await page.goto('/leads?vista=oportunidades')
  await expect(page.getByText('Sin leads')).toHaveCount(0)
  await expect(page.locator('[data-lead-id]')).toHaveCount(advisorBoard)
  const names = (await leadNames(page)).join('\n')
  expect(names).not.toContain(`${PREFIX} admin`)
  expect(names).toContain(`${PREFIX} asesor 0002`)

  const advisorCold = expectedBoard(ADVISOR, true)
  await page.goto('/leads?vista=oportunidades&frio=30')
  await expect(page.locator('[data-lead-id]')).toHaveCount(advisorCold)
})

test('tablero: admin con «solo los míos»', async ({ page }) => {
  test.setTimeout(120_000)
  await loginAs(page, ADMIN)
  await page.goto('/leads?vista=oportunidades&solo_mios=1')
  await expect(page.locator('[data-lead-id]')).toHaveCount(expectedBoard(ADMIN))
  expect((await leadNames(page)).join('\n')).not.toContain(`${PREFIX} asesor`)
})
