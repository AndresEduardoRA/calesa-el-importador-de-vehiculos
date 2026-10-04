import { expect, test, type Page } from '@playwright/test'
import {
  cleanupPantallaFixture,
  cleanupPartsFlowRoleFixture,
  createPantallaFixture,
  createPartsFlowRoleFixture,
  insertPantallaWait,
  pantallaWaits,
  retirePartState,
  type PantallaFixture,
  type PartsFlowRoleFixture,
} from './fixtures/db'
import { loginAs } from './fixtures/login'

/**
 * Verificación en vivo de E3 (`docs/flujos-por-origen.md` §3.7, §12): la pantalla de las
 * esperas entre flujos en `/configuracion/flujos`.
 *
 *  - Como OWNER (el `storageState` por defecto): crear una espera, hacer que bloquee,
 *    pasarla a «solo avisa» y quitarla, **en los dos sentidos**, con su entrada legible en
 *    el historial; el bloque «Conexiones»; los avisos de «Revisar».
 *  - El explicador de flujo de logística abre el detalle de las fases DE la cadena.
 *  - Un rol aditivo con SOLO `flows.parts.write` ve las esperas de USA que lo nombran y no
 *    las puede editar.
 *
 * Fases propias del test (prefijo `E2E Pant`), sin ningún vehículo ni repuesto adentro;
 * `workers: 1`, base local.
 */
let fx: PantallaFixture

test.beforeEach(() => {
  fx = createPantallaFixture()
})

test.afterEach(() => {
  cleanupPantallaFixture()
})

test.afterAll(() => {
  cleanupPantallaFixture()
})

function usaPhase(id: string) {
  return `/configuracion/flujos?flujo=usa&fase=${id}`
}

function partsPhase(id: string) {
  return `/configuracion/flujos?flujo=repuestos&fase=${id}`
}

/**
 * «Qué pide para entrar» → Agregar → Espera → elegir la fase → confirmar.
 *
 * El selector se encuentra por la OPCIÓN que contiene (la fase de prueba, de nombre único), no por
 * su rótulo: en la pestaña Repuestos el rótulo es «Fase de USA a la que espera» mientras China no
 * tiene ninguna fase activa y «Fase de otro flujo a la que espera» en cuanto tiene una (son las
 * que se cargan desde la pantalla, así que la base local puede traerlas). La opción siempre dice
 * «<fase> (<flujo>)».
 */
async function addWait(
  page: Page,
  otherFlow: 'Repuestos' | 'USA',
  phase: string,
) {
  const option = `${phase} (${otherFlow})`
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.getByRole('radio', { name: 'Espera', exact: true }).click()
  await page
    .locator('select', { has: page.locator('option', { hasText: option }) })
    .selectOption({ label: option })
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

async function removeWait(page: Page, name: string) {
  await page.getByRole('button', { name: `Quitar ${name}` }).click()
  await page.getByRole('button', { name: 'Quitar', exact: true }).click()
}

async function openHistory(page: Page) {
  await page.getByRole('radio', { name: 'Historial de cambios' }).click()
}

test('USA → Repuestos: se crea, se hace bloquear, vuelve a «solo avisa» y se quita, con su rastro en el historial', async ({
  page,
}) => {
  const waitName = `Espera a «${fx.names.pAlfa}» de Repuestos`
  await page.goto(usaPhase(fx.states.vBeta))
  await expect(
    page.getByRole('heading', { name: fx.names.vBeta }),
  ).toBeVisible()

  // ── Crear: nace en «solo avisa» y se ve con su nombre ──
  await addWait(page, 'Repuestos', fx.names.pAlfa)
  const card = waitCard(page, waitName)
  await expect(card).toBeVisible()
  await expect(card.getByText('solo avisa', { exact: true })).toBeVisible()
  await expect(
    card.getByText('Se muestra como espera pendiente, pero no frena la fase.'),
  ).toBeVisible()
  expect(pantallaWaits().usa).toEqual([
    { state: fx.names.vBeta, wait: fx.names.pAlfa, blocking: false },
  ])
  // El bloque «Conexiones» la lista, y el aviso de «Revisar» no aparece (no hay cruce).
  const conexiones = page.locator('[aria-labelledby="flow-connections-title"]')
  await expect(conexiones).toContainText('Este flujo espera a… (1)')
  await expect(conexiones).toContainText(
    `«${fx.names.vBeta}» espera a «${fx.names.pAlfa}» de Repuestos`,
  )
  await expect(page.getByText('Esperas cruzadas')).toHaveCount(0)

  // ── Hacer que bloquee: se confirma y dice qué frena ──
  await card.getByRole('button', { name: 'Hacer que bloquee' }).click()
  // El diálogo de confirmación es un `Modal` en un portal (sin rol `dialog`): se busca por su texto.
  await expect(
    page.getByText(
      `hasta que sus repuestos en curso lleguen a «${fx.names.pAlfa}» de Repuestos`,
    ),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Sí, que bloquee' }).click()
  await expect(
    card.getByRole('button', { name: 'Pasar a solo avisa' }),
  ).toBeVisible()
  await expect(card.getByText('bloquea', { exact: true })).toBeVisible()
  expect(pantallaWaits().usa[0]?.blocking).toBe(true)

  // ── Pasar a «solo avisa»: sin confirmación ──
  await card.getByRole('button', { name: 'Pasar a solo avisa' }).click()
  await expect(
    card.getByRole('button', { name: 'Hacer que bloquee' }),
  ).toBeVisible()
  expect(pantallaWaits().usa[0]?.blocking).toBe(false)

  // ── Quitar ──
  await removeWait(page, waitName)
  await expect(page.getByText(waitName)).toHaveCount(0)
  expect(pantallaWaits().usa).toEqual([])
  await expect(conexiones).toContainText(
    'Ninguna fase de este flujo espera a una fase de Repuestos.',
  )

  // ── El historial lo cuenta con el nombre de la espera, en las cuatro entradas ──
  await openHistory(page)
  const entries = page.locator('article', { hasText: waitName })
  await expect(entries).toHaveCount(4)
})

test('Repuestos → USA: lo mismo en el otro sentido, con «su vehículo» como lo que se espera', async ({
  page,
}) => {
  const waitName = `Espera a «${fx.names.vAlfa}» de USA`
  await page.goto(partsPhase(fx.states.pBeta))
  await expect(
    page.getByRole('heading', { name: fx.names.pBeta }),
  ).toBeVisible()

  await addWait(page, 'USA', fx.names.vAlfa)
  const card = waitCard(page, waitName)
  await expect(card).toBeVisible()
  await expect(card.getByText('solo avisa', { exact: true })).toBeVisible()
  expect(pantallaWaits().parts).toEqual([
    { state: fx.names.pBeta, wait: fx.names.vAlfa, blocking: false },
  ])

  await card.getByRole('button', { name: 'Hacer que bloquee' }).click()
  await expect(
    page.getByText(`hasta que su vehículo llegue a «${fx.names.vAlfa}» de USA`),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Sí, que bloquee' }).click()
  await expect(
    card.getByRole('button', { name: 'Pasar a solo avisa' }),
  ).toBeVisible()
  expect(pantallaWaits().parts[0]?.blocking).toBe(true)

  await card.getByRole('button', { name: 'Pasar a solo avisa' }).click()
  await expect(
    card.getByRole('button', { name: 'Hacer que bloquee' }),
  ).toBeVisible()
  expect(pantallaWaits().parts[0]?.blocking).toBe(false)

  await removeWait(page, waitName)
  await expect(page.getByText(waitName)).toHaveCount(0)
  expect(pantallaWaits().parts).toEqual([])

  await openHistory(page)
  await expect(page.locator('article', { hasText: waitName })).toHaveCount(4)
})

test('las esperas se ven en los dos sentidos y el enlace lleva a la pestaña del otro flujo con la fase abierta', async ({
  page,
}) => {
  // «P alfa» espera a «V alfa» (la edita Repuestos); «V beta» espera a «P alfa» (la edita USA).
  insertPantallaWait(fx, 'parts', fx.states.pAlfa, fx.states.vAlfa, true)
  insertPantallaWait(fx, 'usa', fx.states.vBeta, fx.states.pAlfa, false)

  await page.goto(usaPhase(fx.states.vAlfa))
  const conexiones = page.locator('[aria-labelledby="flow-connections-title"]')
  await expect(conexiones).toContainText(
    `«${fx.names.pAlfa}» de Repuestos espera a «${fx.names.vAlfa}»`,
  )
  await expect(conexiones).toContainText('se editan en la pestaña de Repuestos')
  // La fase esperada lo dice en su inspector: son las esperas que impiden borrarla.
  await expect(page.getByText('La esperan otras fases')).toBeVisible()
  await expect(
    page.getByText('No se puede borrar', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Borrar fase' })).toHaveCount(0)

  // El enlace abre la pestaña de Repuestos con la fase que espera ya seleccionada.
  // La fase aparece dos veces (la espera de «V beta» y la que ella misma tiene): cualquiera lleva ahí.
  await conexiones
    .getByRole('link', { name: `«${fx.names.pAlfa}» de Repuestos` })
    .first()
    .click()
  await expect(page).toHaveURL(
    new RegExp(`flujo=repuestos&fase=${fx.states.pAlfa}`),
  )
  await expect(
    page.getByRole('heading', { name: fx.names.pAlfa }),
  ).toBeVisible()
  await expect(
    page.getByText(`Espera a «${fx.names.vAlfa}» de USA`).first(),
  ).toBeVisible()
  // …y desde ahí se ve lo que USA espera de ella, sin poder tocarlo.
  const conexionesParts = page.locator(
    '[aria-labelledby="flow-connections-title"]',
  )
  await expect(conexionesParts).toContainText('Esperan a este flujo… (1)')
  await expect(conexionesParts).toContainText(
    `«${fx.names.vBeta}» de USA espera a «${fx.names.pAlfa}»`,
  )
})

test('un abrazo mortal armado a propósito aparece en «Revisar», en las dos pestañas, y se va al pasarlo a «solo avisa»', async ({
  page,
}) => {
  // Repuestos: «P alfa» espera —bloqueando— a que el vehículo llegue a «V beta».
  insertPantallaWait(fx, 'parts', fx.states.pAlfa, fx.states.vBeta, true)

  // USA, desde la pantalla: «V beta» espera a «P alfa». Mientras sólo avisa no frena: sin aviso.
  await page.goto(usaPhase(fx.states.vBeta))
  await addWait(page, 'Repuestos', fx.names.pAlfa)
  const waitName = `Espera a «${fx.names.pAlfa}» de Repuestos`
  const card = waitCard(page, waitName)
  await expect(card).toBeVisible()
  await expect(page.getByText('Esperas cruzadas')).toHaveCount(0)

  // Al hacerla bloquear se cierra el cruce: cada una espera a que la otra ocurra primero.
  await makeBlocking(page, card)
  const aviso = `Esperas cruzadas: «${fx.names.vBeta}» (USA) espera a «${fx.names.pAlfa}» (Repuestos) y ésa espera a «${fx.names.vBeta}» (USA): se frenan entre sí`
  await expect(page.getByText(aviso)).toBeVisible()

  // El mismo par, mirado desde la otra pestaña.
  await page.goto('/configuracion/flujos?flujo=repuestos')
  await expect(page.getByText(aviso)).toBeVisible()

  // Pasarla a «solo avisa» lo deshace.
  await page.goto(usaPhase(fx.states.vBeta))
  await waitCard(page, waitName)
    .getByRole('button', { name: 'Pasar a solo avisa' })
    .click()
  await expect(
    waitCard(page, waitName).getByRole('button', { name: 'Hacer que bloquee' }),
  ).toBeVisible()
  await expect(page.getByText('Esperas cruzadas')).toHaveCount(0)
})

test('una espera a una fase jubilada se marca en la tarjeta y en «Revisar»', async ({
  page,
}) => {
  insertPantallaWait(fx, 'usa', fx.states.vBeta, fx.states.pAlfa, true)
  retirePartState(fx.states.pAlfa)

  await page.goto(usaPhase(fx.states.vBeta))
  await expect(
    page.getByText(`«${fx.names.pAlfa}» está jubilada`).first(),
  ).toBeVisible()
  await expect(
    page.getByText(
      `«${fx.names.vBeta}» espera a «${fx.names.pAlfa}» de Repuestos, que está jubilada`,
    ),
  ).toBeVisible()
  // Una fase jubilada ya no se ofrece como destino nuevo de una espera.
  await page.getByRole('button', { name: 'Agregar', exact: true }).click()
  await page.getByRole('radio', { name: 'Espera', exact: true }).click()
  await expect(
    page
      .getByLabel('Fase de Repuestos a la que espera')
      .locator('option', { hasText: fx.names.pAlfa }),
  ).toHaveCount(0)
})

test('el explicador de flujo de logística abre el detalle de una fase DE la cadena y dice a qué otro flujo espera', async ({
  page,
}) => {
  insertPantallaWait(fx, 'usa', fx.states.vBeta, fx.states.pAlfa, true)

  await page.goto('/logistica/cadena')
  await page.getByRole('button', { name: 'Cómo funciona la logística' }).click()
  const dialog = page.getByRole('dialog', {
    name: 'Cómo funciona la logística',
  })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('svg.animate-spin')).toHaveCount(0)

  await dialog.getByRole('tab', { name: 'La cadena' }).click()
  // La lista de la cadena es clicable: antes sólo abrían Subasta, Venta y entrega y las jubiladas.
  await dialog.getByRole('button', { name: new RegExp(fx.names.vBeta) }).click()
  // El detalle es un `Modal` en un portal (sin rol `dialog`): se busca por su contenido.
  await expect(
    page.getByText('Espera a otro flujo', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText(`Repuestos en «${fx.names.pAlfa}»`).first(),
  ).toBeVisible()
  await expect(
    page.getByText('bloquea el avance mientras falte algún repuesto'),
  ).toBeVisible()
})

test.describe('quien sólo configura Repuestos', () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  let role: PartsFlowRoleFixture

  test.beforeEach(() => {
    role = createPartsFlowRoleFixture()
  })

  test.afterEach(() => {
    cleanupPartsFlowRoleFixture(role)
  })

  test('ve las esperas de USA que lo nombran, sin enlace ni controles, y no puede borrar la fase esperada', async ({
    page,
  }) => {
    // «V beta» (USA) espera a «P alfa» (Repuestos). Quien tiene `flows.parts.write` no tiene
    // la clave de USA: las ve y no las edita.
    insertPantallaWait(fx, 'usa', fx.states.vBeta, fx.states.pAlfa, true)
    await loginAs(page, role.advisorEmail)

    await page.goto(partsPhase(fx.states.pAlfa))
    await expect(
      page.getByRole('heading', { name: fx.names.pAlfa }),
    ).toBeVisible()

    const conexiones = page.locator(
      '[aria-labelledby="flow-connections-title"]',
    )
    await expect(conexiones).toContainText('Esperan a este flujo… (1)')
    await expect(conexiones).toContainText(
      `«${fx.names.vBeta}» de USA espera a «${fx.names.pAlfa}»`,
    )
    // Sin la pestaña de USA no hay enlace a ella: la espera se ve, sin ir a ningún lado.
    await expect(conexiones.getByRole('link')).toHaveCount(0)
    // Y ninguna fila de esa lista tiene con qué cambiarse.
    await expect(
      conexiones
        .locator('li', { hasText: fx.names.vBeta })
        .getByRole('button', {
          name: /bloquee|solo avisa|Quitar/,
        }),
    ).toHaveCount(0)

    // La fase está esperada: no se puede borrar, y el inspector dice por qué.
    await expect(page.getByText('La esperan otras fases')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Borrar fase' })).toHaveCount(
      0,
    )

    // La pestaña de USA no se le abre: `?flujo=usa` cae a la suya.
    await page.goto(usaPhase(fx.states.vBeta))
    await expect(
      page.getByRole('heading', { name: 'El camino del repuesto' }),
    ).toBeVisible()
    expect(pantallaWaits().usa).toEqual([
      { state: fx.names.vBeta, wait: fx.names.pAlfa, blocking: true },
    ])
  })
})
