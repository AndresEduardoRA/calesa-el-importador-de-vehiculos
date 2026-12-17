import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { CONTENEDOR_DB } from './fixtures/stack'

/**
 * Verificación en vivo de D1 (`docs/flujos-por-origen.md` §12): la demora en China.
 *
 *  - **La regla**, en la pestaña China de `/configuracion/flujos`: nace apagada, se enciende con la
 *    confirmación que cuenta a quién avisa, y recién entonces el inspector de la fase muestra
 *    «Alerta por demora» con su umbral propio (que se guarda). Apagada, la sección desaparece.
 *  - **El aviso**: con la regla encendida, el cron avisa de la unidad que lleva más días que el
 *    umbral al dueño (tiene `china.unit.advance` y una salida libre) y de ninguna otra, y el aviso
 *    de `/notificaciones` abre `/china/unidades/[id]`. Una fase que sólo sale a una fase jubilada
 *    no avisa a nadie.
 *  - **«Revisar»** marca esa fase sin salida activa (sin migración).
 *
 * Fases y unidades propias del test (prefijo `E2E D1`), armadas por `psql` dentro del contenedor de
 * la base local (mismo patrón que `fixtures/db.ts`) y limpiadas siempre: `flujos-china.spec.ts`
 * exige que China no tenga fases de más. Como OWNER (el `storageState` por defecto); `workers: 1`.
 *
 * A quién avisa el cron con cada rol y cada lista de roles lo mide la sonda
 * (`test/sql-parity/china-stale-probe.ts`) con actores reales; acá se ve de punta a punta con el dueño.
 */

const CONTAINER = CONTENEDOR_DB
const PREFIX = 'E2E D1'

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
  /** La fase abierta (sale a «destino») y la que sólo sale a una fase jubilada. */
  states: { open: string; dest: string; dead: string; retired: string }
  names: { open: string; dest: string; dead: string; retired: string }
  units: { open: string; dead: string }
  models: { open: string; dead: string }
}

function cleanup(): void {
  psql(`
    delete from notifications where type = 'china_unit_stalled';
    delete from flow_settings where flow_key = 'china';
    delete from china_units where model_label like '${PREFIX}%';
    delete from audit_logs
     where target_table = 'china_unit_states'
       and (new_data->>'name' like '${PREFIX}%' or old_data->>'name' like '${PREFIX}%');
    delete from china_unit_states where name like '${PREFIX}%';
  `)
}

function createFixture(): Fixture {
  cleanup()
  const ownerId = psql(
    `select id from profiles where email = 'owner@importadora.bo'`,
  )
  const names = {
    open: `${PREFIX} abierta`,
    dest: `${PREFIX} destino`,
    dead: `${PREFIX} sin salida activa`,
    retired: `${PREFIX} jubilada`,
  }
  const state = (name: string, sort: number, active = true) =>
    psql(`
      insert into china_unit_states (name, sort_order, is_active, created_by)
      values ('${name}', ${sort}, ${active}, '${ownerId}') returning id`)
  const states = {
    open: state(names.open, 9880),
    dest: state(names.dest, 9881),
    dead: state(names.dead, 9882),
    retired: state(names.retired, 9883, false),
  }
  psql(`
    insert into china_unit_state_transitions (from_state_id, to_state_id, created_by) values
      ('${states.open}', '${states.dest}', '${ownerId}'),
      ('${states.dest}', '${states.open}', '${ownerId}'),
      ('${states.dead}', '${states.retired}', '${ownerId}')`)
  const models = { open: `${PREFIX} modelo A`, dead: `${PREFIX} modelo B` }
  const unit = (model: string, stateId: string) => {
    const id = psql(`
      insert into china_units (model_label, client_name, current_state_id, created_at)
      values ('${model}', '${PREFIX} cliente', '${stateId}', now() - interval '20 days') returning id`)
    psql(`
      insert into china_unit_state_history (unit_id, from_state_id, to_state_id, changed_at)
      values ('${id}', null, '${stateId}', now() - interval '20 days')`)
    return id
  }
  return {
    states,
    names,
    models,
    units: {
      open: unit(models.open, states.open),
      dead: unit(models.dead, states.dead),
    },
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

/** `flow_settings.stale_alert` de China; `null` = el flujo todavía no tiene fila (nace apagada). */
function chinaStaleAlert(): boolean | null {
  const v = psql(
    `select stale_alert from flow_settings where flow_key = 'china'`,
  )
  return v === '' ? null : v === 't'
}

function phaseThreshold(id: string): number | null {
  const v = psql(
    `select stale_after_days from china_unit_states where id = '${id}'`,
  )
  return v === '' ? null : Number(v)
}

/** Corre el cron y devuelve cuántos avisos creó para cada unidad de prueba, por rótulo. */
function runCron(): { open: number; dead: number } {
  psql(`delete from notifications where type = 'china_unit_stalled'`)
  psql(`select notify_stalled_china_units()`)
  const count = (unit: string) =>
    Number(
      psql(
        `select count(*) from notifications where type = 'china_unit_stalled' and ref_id = '${unit}'`,
      ),
    )
  return { open: count(fx.units.open), dead: count(fx.units.dead) }
}

test('la regla nace apagada, se enciende con la confirmación que cuenta a quién avisa, el inspector muestra el umbral y se apaga', async ({
  page,
}) => {
  expect(chinaStaleAlert()).toBeNull()
  await page.goto(chinaPhase(fx.states.open))
  await expect(page.getByRole('heading', { name: fx.names.open })).toBeVisible()

  // ── Apagada: el interruptor lo dice, la sección del inspector no existe y el cron calla ──
  const toggle = page.getByRole('switch', { name: /^Alerta por demora:/ })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(
    page.getByRole('heading', { name: 'Alerta por demora' }),
  ).toHaveCount(0)
  expect(runCron()).toEqual({ open: 0, dead: 0 })

  // ── Encender: la confirmación dice que avisa a quien puede mover la unidad ──
  await toggle.click()
  await expect(page.getByText('Desde mañana el sistema avisa')).toBeVisible()
  await expect(page.getByText('Mover unidades China de fase')).toBeVisible()
  await page.getByRole('button', { name: 'Encender', exact: true }).click()
  await expect(
    page.getByRole('switch', { name: /^Alerta por demora: encendida/ }),
  ).toHaveAttribute('aria-checked', 'true')
  expect(chinaStaleAlert()).toBe(true)

  // ── El inspector muestra la sección, con el umbral heredado; escribir uno propio lo guarda ──
  await expect(
    page.getByRole('heading', { name: 'Alerta por demora' }),
  ).toBeVisible()
  const days = page.getByLabel('Días antes de alertar por demora')
  await expect(days).toHaveValue('')
  await days.fill('3')
  await days.blur()
  await expect.poll(() => phaseThreshold(fx.states.open)).toBe(3)

  // ── Apagar: la sección desaparece y no se pierde el umbral ──
  await page.getByRole('switch', { name: /^Alerta por demora:/ }).click()
  await expect(page.getByText('El sistema deja de avisar')).toBeVisible()
  await page.getByRole('button', { name: 'Apagar', exact: true }).click()
  await expect(
    page.getByRole('switch', { name: /^Alerta por demora: apagada/ }),
  ).toHaveAttribute('aria-checked', 'false')
  expect(chinaStaleAlert()).toBe(false)
  await expect(
    page.getByRole('heading', { name: 'Alerta por demora' }),
  ).toHaveCount(0)
  expect(phaseThreshold(fx.states.open)).toBe(3)
  expect(runCron()).toEqual({ open: 0, dead: 0 })
})

test('encendida, el cron avisa de la unidad vencida a quien la puede mover y de ninguna más; el aviso abre la ficha', async ({
  page,
}) => {
  await page.goto(chinaPhase(fx.states.open))
  await page.getByRole('switch', { name: /^Alerta por demora:/ }).click()
  await page.getByRole('button', { name: 'Encender', exact: true }).click()
  await expect(
    page.getByRole('switch', { name: /^Alerta por demora: encendida/ }),
  ).toHaveAttribute('aria-checked', 'true')

  // La unidad de la fase con salida libre avisa (20 días contra el umbral por defecto);
  // la de la fase que sólo sale a una jubilada, a nadie: nadie puede moverla.
  const ran = runCron()
  expect(ran.open).toBeGreaterThan(0)
  expect(ran.dead).toBe(0)
  // El dueño es uno de los destinatarios y la ventana de 72 h no repite el aviso.
  expect(
    Number(
      psql(`
        select count(*) from notifications n join profiles p on p.id = n.recipient_id
         where n.type = 'china_unit_stalled' and n.ref_id = '${fx.units.open}'
           and p.email = 'owner@importadora.bo'`),
    ),
  ).toBe(1)
  psql(`select notify_stalled_china_units()`)
  expect(
    Number(
      psql(
        `select count(*) from notifications where type = 'china_unit_stalled' and ref_id = '${fx.units.open}'`,
      ),
    ),
  ).toBe(ran.open)

  // ── El aviso, en /notificaciones, abre la ficha de la unidad ──
  await page.goto('/notificaciones')
  const aviso = page
    .getByRole('link')
    .filter({ hasText: `La unidad "${fx.models.open}" lleva 20 días` })
  await expect(aviso).toBeVisible()
  await expect(aviso).toContainText('Unidad China trabada')
  await expect(aviso).not.toContainText(`${PREFIX} cliente`)
  await aviso.click()
  await expect(page).toHaveURL(
    new RegExp(`/china/unidades/${fx.units.open}(\\?|$)`),
  )
  await expect(page.getByText(fx.models.open).first()).toBeVisible()
})

test('«Revisar» marca la fase sin salida activa, y dice que sólo sale a fases jubiladas', async ({
  page,
}) => {
  await page.goto(chinaPhase(fx.states.dead))
  await expect(page.getByRole('heading', { name: fx.names.dead })).toBeVisible()
  // Con las fases de prueba solas dice cuál («… no tiene salida activa: sólo sale a fases jubiladas»);
  // si la base trae otras fases de China sin salida, las cuenta («N fases sin salida»): la fase de
  // prueba es una de ellas en los dos casos y la franja no puede decir «Ninguna fase quedó sin salida».
  await expect(
    page.getByText(
      new RegExp(
        `«${fx.names.dead}» no tiene salida activa: sólo sale a fases jubiladas|\\d+ fases sin salida`,
      ),
    ),
  ).toBeVisible()
  await expect(page.getByText('Ninguna fase quedó sin salida')).toHaveCount(0)
})
