import path from 'node:path'
import { expect, test } from '@playwright/test'
import {
  approvedVehicleDocumentCount,
  cleanupTestPhaseFixture,
  createDocumentTypeNamed,
  createTestPhaseFixture,
  deleteDocumentTypeNamed,
  waitForVehicleState,
  type TestPhaseFixture,
} from './fixtures/db'

/**
 * Verificación en vivo de A6 (`docs/repuestos-y-flujos.md` §12), como owner:
 * crear un requisito de dato («Naviera», bloqueante) y uno de documento
 * («DUI», PDF, 2 a 4 archivos, bloqueante) en una fase de prueba, y
 * confirmar que la cadena y el avance del vehículo los respetan — primero
 * bloqueado (con el motivo nombrando los dos), después de cumplir los dos,
 * permitido.
 *
 * `workers: 1` (`playwright.config.ts`): este spec escribe estado real en la
 * base local de este dev y no corre dentro de un `BEGIN … ROLLBACK`.
 */
let fixture: TestPhaseFixture

test.beforeAll(() => {
  fixture = createTestPhaseFixture()
  // Los tipos de documento de producción no incluyen «DUI», que el spec elige por nombre.
  createDocumentTypeNamed('DUI')
})

test.afterAll(() => {
  cleanupTestPhaseFixture(fixture)
  deleteDocumentTypeNamed('DUI')
})

test('un requisito de dato y uno de documento (PDF, 2 a 4) bloquean la fase y luego la dejan avanzar', async ({
  page,
}) => {
  // ── 1. Crear los dos requisitos desde /configuracion/flujos ────────────
  await page.goto('/configuracion/flujos')
  await page.getByRole('radio', { name: 'Lista' }).click()
  // `.last()`: el handle de arrastre también lleva el nombre de la fase en
  // su aria-label ("Arrastrar «…»"); la fila en sí es el botón siguiente.
  await page
    .getByRole('button', { name: new RegExp(fixture.phaseName) })
    .last()
    .click()

  // El inspector tiene varias `<section className="border-t ...">` (una por
  // bloque: transiciones, roles, requisitos…) con el mismo encabezado visual
  // que la columna «Qué pide para entrar» de la vista Lista — `.last()`
  // porque el inspector se monta DESPUÉS de esa tabla en el DOM.
  const reqSection = page
    .locator('section', { hasText: 'Qué pide para entrar' })
    .last()

  // Requisito de dato: «Naviera», bloqueante.
  await reqSection.getByRole('button', { name: 'Agregar', exact: true }).click()
  await reqSection.getByRole('radio', { name: 'Dato' }).click()
  await reqSection.getByLabel('Dato').selectOption({ label: 'Naviera' })
  await reqSection.locator('button:has-text("Agregar")').last().click()

  await reqSection
    .getByRole('button', { name: 'Hacer que bloquee' })
    .first()
    .click()
  await page.getByRole('button', { name: 'Sí, que bloquee' }).click()

  // Requisito de documento: DUI, sólo PDF, 2 a 4 archivos, bloqueante.
  await reqSection.getByRole('button', { name: 'Agregar', exact: true }).click()
  await reqSection
    .getByLabel('Tipo de documento')
    .selectOption({ label: 'DUI' })
  const numberInputs = reqSection.locator('input[type="number"]')
  await numberInputs.nth(0).fill('2')
  await numberInputs.nth(1).fill('4')
  await reqSection.getByText('Restringir formatos', { exact: true }).click()
  await reqSection.getByText('PDF', { exact: true }).click()
  await reqSection.locator('button:has-text("Agregar")').last().click()

  await reqSection
    .getByRole('button', { name: 'Hacer que bloquee' })
    .last()
    .click()
  await page.getByRole('button', { name: 'Sí, que bloquee' }).click()

  await expect(reqSection.getByText('PDF · 2 a 4 archivos')).toBeVisible()
  // Los dos quedaron BLOQUEANDO (el botón ofrece volver a «solo avisa»): el rótulo de arriba sólo
  // dice que el DUI se agregó. Sin esta espera el goto de abajo puede abortar la server action que
  // lo hace bloquear, y la ficha lee la fase con un solo requisito bloqueante.
  await expect(
    reqSection.getByRole('button', { name: 'Pasar a solo avisa' }),
  ).toHaveCount(2)

  // ── 2. La ficha del vehículo anticipa lo que la fase pide ───────────────
  // `/logistica/vehiculo/[id]` (no `/vehiculos/usa/[id]`): el checklist
  // completo (`DocumentChecklistPanel`) sólo vive en el detalle logístico.
  await page.goto(`/logistica/vehiculo/${fixture.vehicleId}`)
  await page.waitForLoadState('networkidle')

  await page.getByRole('button', { name: /^Documentos/ }).click()
  const docsDrawer = page.getByRole('dialog')
  // La fase de prueba está más adelante en la cadena que la actual: su grupo
  // nace colapsado (`AccordionSection`, `defaultOpen` sólo para la actual).
  await docsDrawer.locator('summary', { hasText: fixture.phaseName }).click()
  await expect(
    docsDrawer.getByText(
      new RegExp(`Se pide en ${fixture.phaseName}.*PDF.*0 de 2-4`),
    ),
  ).toBeVisible()
  await page.keyboard.press('Escape')

  // ── 3. El avance está bloqueado: el destino nombra los dos requisitos ───
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  const target = page.getByRole('button', {
    name: new RegExp(fixture.phaseName),
  })
  await expect(target).toBeDisabled()
  await expect(target).toHaveAttribute('title', /DUI/)
  await expect(target).toHaveAttribute('title', /Naviera/)
  await page.keyboard.press('Escape')

  // ── 4. Cumplir el requisito de dato: cargar la Naviera en «Transporte» ──
  // Acotado a la tarjeta: desde el paso 2 la ficha tiene también el «Editar» de «Chapería».
  await page
    .getByTestId('transport-card')
    .getByRole('button', { name: /Completar transporte|Editar/ })
    .click()
  const carrierSelect = page.locator('select[name="carrier_company_id"]')
  await carrierSelect.selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Guardar' }).click()
  await page.waitForLoadState('networkidle')

  // Sigue bloqueado: falta el documento.
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  await expect(
    page.getByRole('button', { name: new RegExp(fixture.phaseName) }),
  ).toHaveAttribute('title', /DUI/)
  await page.keyboard.press('Escape')

  // ── 5. Cumplir el requisito de documento: subir y aprobar 2 DUI (PDF) ───
  // Un requisito de una fase futura no se puede pre-cargar desde el
  // checklist (`locked`, a propósito — A6 no cambió eso). La vía es el
  // uploader de propósito general de «Historial de documentos», que no está
  // atado a ninguna fase: el evaluador sólo mira si hay un aprobado y vivo
  // del tipo pedido, sin importar por dónde entró.
  //
  // `DocumentHistoryPanel` vive DENTRO del mismo cajón «Documentos» que el
  // checklist (ambos son `bodies.documentos` de `VehicleDrawerGrid`): el
  // `Drawer` desmonta su contenido al cerrarse, así que hay que volver a
  // abrirlo acá — no sigue existiendo desde el paso 2.
  const fixturePdf = path.join(__dirname, 'fixtures', 'sample.pdf')
  await page.getByRole('button', { name: /^Documentos/ }).click()
  const historyHeading = docsDrawer.getByRole('heading', {
    name: 'Historial de documentos',
  })
  const typeSelect = historyHeading.locator('xpath=following::select[1]')
  const fileInput = historyHeading.locator(
    'xpath=following::input[@type="file"][1]',
  )
  // `handleReview` dispara `router.refresh()`, que llega DESPUÉS del PATCH: hasta entonces la fila
  // recién aprobada sigue diciendo «Por revisar» y un `.first()` volvería a aprobarla. Por eso cada
  // vuelta ubica la fila que está por revisar (la única, porque la anterior ya se esperó en
  // «Aprobado») y espera «Aprobado» en el recuento de filas, no un `networkidle`.
  const rows = docsDrawer.locator('tr')
  for (let i = 1; i <= 2; i++) {
    await typeSelect.selectOption({ label: 'DUI' })
    await fileInput.setInputFiles(fixturePdf)
    const pending = rows.filter({ hasText: 'Por revisar' })
    await expect(pending).toHaveCount(1)
    await pending.getByRole('button', { name: 'Aprobar' }).click()
    await expect(rows.filter({ hasText: 'Aprobado' })).toHaveCount(i)
    await expect(pending).toHaveCount(0)
  }
  // Los dos aprobados DE VERDAD en la base: es lo que pide `min_files = 2`.
  expect(approvedVehicleDocumentCount(fixture.vehicleId, 'DUI')).toBe(2)
  await page.keyboard.press('Escape')

  // ── 6. Ahora sí: la cadena y el avance respetan los dos requisitos ──────
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  const readyTarget = page.getByRole('button', {
    name: new RegExp(fixture.phaseName),
  })
  await expect(readyTarget).toBeEnabled()
  await readyTarget.click()
  // `StateChanger.pick()` pide una nota opcional por `usePrompt()` antes de
  // llamar `onChange` — su botón es "Confirmar" (el default de
  // `ConfirmOptions`), no "Guardar" (eso es el modal de Transporte).
  await page.getByRole('button', { name: 'Confirmar' }).click()

  // El vehículo SE MOVIÓ: lo dice la base. Ver el nombre de la fase en la pantalla no prueba
  // nada (el selector de destinos ya la lista).
  await waitForVehicleState(fixture.vehicleId, fixture.phaseId)
})
