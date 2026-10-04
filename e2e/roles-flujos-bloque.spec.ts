import { expect, test } from '@playwright/test'
import { removeAdminKey, restoreAdminKey } from './fixtures/db'

/**
 * R1 de `docs/flujos-por-origen.md` (§6.4, §12), en vivo y como dueño: el
 * bloque «Flujos» de `/configuracion/roles` dice qué puede cada rol de sistema,
 * la matriz filtra y cuenta, y el guardián se espeja en el interruptor.
 */
const KEY = 'flows.parts.write'
const KEY_NAME = 'Configurar el flujo de repuestos'

function usaRow(page: import('@playwright/test').Page) {
  return page.locator('[data-flow="usa"]')
}

test('el bloque «Flujos» describe a dueño y asesor, y la matriz filtra y cuenta', async ({
  page,
}) => {
  await page.goto('/configuracion/roles')

  // Dueño (seleccionado por defecto): «Siempre» por ser dueño, y entra a Logística.
  await expect(page.getByRole('heading', { name: 'Flujos' })).toBeVisible()
  await expect(usaRow(page).getByText('Siempre', { exact: true })).toBeVisible()
  await expect(
    usaRow(page).getByText('Por ser dueño', { exact: true }).first(),
  ).toBeVisible()
  await expect(page.getByText('Este rol entra')).toBeVisible()
  await expect(page.locator('[data-flow="parts"]')).toBeVisible()
  // Las tres filas, en el orden de las pestañas de /configuracion/flujos.
  await expect(page.locator('[data-flow]')).toHaveCount(3)
  expect(
    await page
      .locator('[data-flow]')
      .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-flow'))),
  ).toEqual(['usa', 'china', 'parts'])
  // China (C2 le siembra las tres claves al dueño): ve y configura. «Mover» depende
  // de las fases que haya cargadas, así que no se afirma el rótulo.
  await expect(
    page.locator('[data-flow="china"]').getByText('Sí', { exact: true }),
  ).toHaveCount(2)

  // Asesor: por conteo de fases, no «Siempre».
  await page
    .getByRole('button', { name: /Asesor/ })
    .first()
    .click()
  await expect(usaRow(page).getByText('Siempre', { exact: true })).toHaveCount(
    0,
  )
  await expect(
    usaRow(page).getByText(/Hasta \d+ de \d+ fases|^Ninguna$/),
  ).toBeVisible()
  await expect(page.getByText('Este rol no entra')).toBeVisible()
  // China: al asesor C2 no le siembra ninguna clave, y sin la de mover no hay detalle.
  const china = page.locator('[data-flow="china"]')
  await expect(china.getByText('No', { exact: true })).toHaveCount(2)
  await expect(china.getByText('Falta la clave', { exact: true })).toBeVisible()

  // Matriz: conteo y filtro coherentes.
  const header = await page.getByText(/^\d+ de \d+ permisos$/).textContent()
  const [, on, total] = /^(\d+) de (\d+) permisos$/.exec(header ?? '') ?? []
  const switches = page.getByRole('switch')
  await page.getByRole('radio', { name: 'Las que tiene' }).click()
  await expect(switches).toHaveCount(Number(on))
  await page.getByRole('radio', { name: 'Las que no tiene' }).click()
  await expect(switches).toHaveCount(Number(total) - Number(on))
})

test('la última clave protegida no se puede apagar y dice por qué; la celda salta a su fila', async ({
  page,
}) => {
  const had = removeAdminKey(KEY)
  try {
    await page.goto('/configuracion/roles')

    // El dueño es ahora el único con la clave.
    const toggle = page.getByRole('switch', { name: KEY_NAME })
    await expect(toggle).toBeDisabled()
    await expect(
      page.getByText(`Es el último rol con «${KEY_NAME}»`),
    ).toBeVisible()

    // Admin ya no la tiene: sigue pudiendo marcársela (se la da el dueño).
    await page
      .getByRole('button', { name: /Administrador/ })
      .first()
      .click()
    await expect(page.getByRole('switch', { name: KEY_NAME })).toBeEnabled()

    // La celda de la clave lleva a su fila de la matriz.
    await page.getByRole('radio', { name: 'Las que tiene' }).click()
    await page
      .locator('[data-flow="parts"]')
      .getByRole('button', { name: `«${KEY_NAME}»` })
      .click()
    await expect(page.getByRole('radio', { name: 'Todas' })).toBeChecked()
    await expect(
      page.locator(`#perm-${KEY.replace(/\./g, '\\.')}`),
    ).toBeVisible()
  } finally {
    restoreAdminKey(KEY, had)
  }
})
