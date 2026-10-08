import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  addHistoryNoteBehindTheApp,
  addNoteBehindTheApp,
  blocNotasFacts,
  cleanupBlocNotas,
  createBlocNotas,
  deleteNoteBehindTheApp,
  latestNoteId,
  type BlocNotasFixture,
} from './fixtures/db'

/**
 * El bloc de notas del vehículo (S2), en el cajón «Bitácora» de `/logistica/vehiculo/[id]`: una sola
 * línea de tiempo con los cambios de fase y las notas sueltas; se escribe sin cambiar de fase; la nota
 * escrita al cambiar de fase se ve y se edita ahí; una nota puede llevar archivos, que son documentos
 * del vehículo y aparecen también en «Documentos».
 *
 * La regla de autoría (sólo el autor edita o borra) y los rechazos de la base se miden por la API en
 * `test/sql-parity/vehicle-notes-probe.ts`; acá se prueba lo que ve la persona: que la lista refleja
 * cada cambio SIN recargar a mano, que los botones sólo salen en las notas propias, y que si un
 * archivo falla la nota queda y el error lo dice.
 *
 * Vehículo y fases propios (`E2E BN`): nada del seed se toca.
 */

let fx: BlocNotasFixture
test.beforeEach(() => {
  fx = createBlocNotas()
})
test.afterEach(() => cleanupBlocNotas())

/** Un aviso de sonner con ese texto. */
function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text })
}

/** Abre la ficha y el cajón «Bitácora»; devuelve el bloc de notas. */
async function openBloc(page: Page): Promise<Locator> {
  await page.goto(`/logistica/vehiculo/${fx.vehicle.id}`)
  await page.getByRole('button', { name: /Bitácora/ }).click()
  const bloc = page.getByRole('region', { name: 'Bloc de notas' })
  await expect(bloc).toBeVisible()
  return bloc
}

/** Escribe y guarda una nota suelta. */
async function writeNote(bloc: Locator, text: string) {
  await bloc.getByLabel('Nota nueva').fill(text)
  await bloc.getByRole('button', { name: 'Guardar nota' }).click()
}

/** La fila (li) de la línea de tiempo que tiene ese texto. */
function entryWith(bloc: Locator, text: string | RegExp): Locator {
  return bloc.getByRole('listitem').filter({ hasText: text })
}

test('sin nada todavía, el bloc lo dice y se puede escribir la primera nota sin cambiar de fase', async ({
  page,
}) => {
  // Sin ni siquiera la entrada al flujo en el historial: el bloc está vacío de verdad.
  cleanupBlocNotas()
  fx = createBlocNotas({ withHistory: false })
  const bloc = await openBloc(page)
  await expect(
    bloc.getByText('Todavía no hay nada en la bitácora'),
  ).toBeVisible()

  await writeNote(bloc, 'Hablé con la naviera: confirma zarpe el lunes')

  // La lista se actualiza sola (sin recargar): la nota suelta, ubicada en la fase actual.
  const entry = entryWith(bloc, 'Hablé con la naviera')
  await expect(entry).toBeVisible()
  // Sin historial todavía, la nota es de antes de entrar al flujo.
  await expect(entry.getByText('Antes de entrar al flujo')).toBeVisible()
  await expect(toast(page, 'Nota guardada')).toBeVisible()
  // El formulario se limpia y la carátula del cajón ya cuenta la nota.
  await expect(bloc.getByLabel('Nota nueva')).toHaveValue('')
  expect(blocNotasFacts(fx.vehicle.id).notes).toEqual([
    'Hablé con la naviera: confirma zarpe el lunes',
  ])
})

test('una nota vacía o de sólo espacios y saltos de línea no se guarda y el mensaje es claro', async ({
  page,
}) => {
  const bloc = await openBloc(page)

  await bloc.getByRole('button', { name: 'Guardar nota' }).click()
  await expect(bloc.getByRole('alert')).toHaveText('Escribí la nota.')

  await writeNote(bloc, '   \n\n  ')
  await expect(bloc.getByRole('alert')).toHaveText('Escribí la nota.')
  expect(blocNotasFacts(fx.vehicle.id).notes).toEqual([])
})

test('el tope es de 2000: no deja escribir más, el contador lo dice y 2000 justos se guardan', async ({
  page,
}) => {
  const bloc = await openBloc(page)
  const field = bloc.getByLabel('Nota nueva')
  await field.fill('x'.repeat(2001))

  await expect(field).toHaveValue('x'.repeat(2000))
  await expect(bloc.getByText('2000 / 2000')).toBeVisible()

  await bloc.getByRole('button', { name: 'Guardar nota' }).click()
  await expect(toast(page, 'Nota guardada')).toBeVisible()
  expect(blocNotasFacts(fx.vehicle.id).notes.map((n) => n.length)).toEqual([
    2000,
  ])
})

test('la nota que se escribe al cambiar de fase se ve en el bloc, se edita ahí, y el historial no cambia', async ({
  page,
}) => {
  await page.goto(`/logistica/vehiculo/${fx.vehicle.id}`)
  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  await page
    .getByRole('button', { name: fx.phases.toName, exact: true })
    .click()

  // El prompt de la nota lleva el tope y el contador.
  const prompt = page.locator('input[type="text"]')
  await expect(prompt).toHaveAttribute('maxlength', '2000')
  await expect(page.getByText('0 / 2000')).toBeVisible()
  await prompt.fill('Salió de patio')
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByText(fx.phases.toName).first()).toBeVisible()
  await expect.poll(() => blocNotasFacts(fx.vehicle.id).phaseNotes).toBe(1)

  await page.getByRole('button', { name: /Bitácora/ }).click()
  const bloc = page.getByRole('region', { name: 'Bloc de notas' })
  const entry = entryWith(bloc, `${fx.phases.fromName} → ${fx.phases.toName}`)
  await expect(entry).toBeVisible()
  await expect(entry.getByText('Salió de patio')).toBeVisible()

  // Editar en el lugar.
  await entry.getByRole('button', { name: /Editar/ }).click()
  const editor = bloc.getByRole('form', { name: 'Editar la nota' })
  await editor.getByLabel('Texto de la nota').fill('Salió de patio el martes')
  await editor.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(entry.getByText('Salió de patio el martes')).toBeVisible()
  await expect(entry.getByText(/editada/)).toBeVisible()

  // Y una nota suelta ahora cae en la fase nueva.
  await writeNote(bloc, 'Ya en destino')
  await expect(
    entryWith(bloc, 'Ya en destino').getByText(
      `En la fase «${fx.phases.toName}»`,
    ),
  ).toBeVisible()

  const facts = blocNotasFacts(fx.vehicle.id)
  expect(facts.notes).toEqual(['Salió de patio el martes', 'Ya en destino'])
  // El historial guarda lo que se escribió.
  expect(facts.historyNotes).toContain('Salió de patio')
})

test('cancelar la edición no cambia nada', async ({ page }) => {
  const bloc = await openBloc(page)
  await writeNote(bloc, 'Texto original')
  const entry = entryWith(bloc, 'Texto original')
  await expect(entry).toBeVisible()

  await entry.getByRole('button', { name: /Editar/ }).click()
  const editor = bloc.getByRole('form', { name: 'Editar la nota' })
  await editor.getByLabel('Texto de la nota').fill('Otro texto')
  await editor.getByRole('button', { name: 'Cancelar' }).click()

  await expect(entry.getByText('Texto original')).toBeVisible()
  expect(blocNotasFacts(fx.vehicle.id).notes).toEqual(['Texto original'])
})

test('la nota de otra persona no muestra Editar ni Borrar, y una nota del historial es de sólo lectura', async ({
  page,
}) => {
  addNoteBehindTheApp(fx.vehicle.id, fx.otherAuthorId, 'Nota de otra persona')
  addHistoryNoteBehindTheApp(
    fx.vehicle.id,
    'Cambio automático al vencer la subasta',
  )
  const bloc = await openBloc(page)

  const other = entryWith(bloc, 'Nota de otra persona')
  await expect(other).toBeVisible()
  await expect(other.getByRole('button', { name: /Editar/ })).toHaveCount(0)
  await expect(other.getByRole('button', { name: /Borrar/ })).toHaveCount(0)

  const readonly = entryWith(bloc, 'Cambio automático al vencer la subasta')
  await expect(readonly).toBeVisible()
  await expect(
    readonly.getByText('Nota del historial: no se edita'),
  ).toBeVisible()
  await expect(readonly.getByRole('button')).toHaveCount(0)
})

test('adjuntar un archivo con su tipo: queda en la nota y también en Documentos', async ({
  page,
}) => {
  const bloc = await openBloc(page)
  await bloc.getByLabel('Nota nueva').fill('Llegó la factura')
  await bloc
    .getByLabel('Elegir archivos para la nota')
    .setInputFiles('e2e/fixtures/sample.pdf')

  // Sin tipo no se guarda: cada archivo pide el suyo.
  await bloc.getByRole('button', { name: 'Guardar nota' }).click()
  await expect(bloc.getByRole('alert')).toHaveText(
    'Elegí el tipo de cada archivo.',
  )
  expect(blocNotasFacts(fx.vehicle.id).notes).toEqual([])

  const select = bloc.getByLabel('Tipo de documento')
  await select.selectOption({ index: 1 })
  const chosenType = await select.locator('option:checked').innerText()
  await bloc.getByRole('button', { name: 'Guardar nota' }).click()

  const entry = entryWith(bloc, 'Llegó la factura')
  await expect(entry).toBeVisible()
  const file = entry.getByRole('listitem').filter({ hasText: 'sample.pdf' })
  await expect(file).toBeVisible()
  await expect(file.getByText(chosenType)).toBeVisible()
  await expect(file.getByText('Por revisar')).toBeVisible()
  await expect(file.getByRole('link', { name: /sample\.pdf/ })).toHaveAttribute(
    'href',
    /^https?:/,
  )

  const facts = blocNotasFacts(fx.vehicle.id)
  expect(facts.documents).toEqual([
    { filename: 'sample.pdf', status: 'uploaded', type: chosenType },
  ])
  expect(facts.linkedDocuments).toBe(1)

  // Es un documento del vehículo como cualquier otro: está en el cajón Documentos.
  await page.keyboard.press('Escape')
  await page
    .getByRole('button', { name: /Documentos/ })
    .first()
    .click()
  await expect(
    page
      .getByRole('dialog')
      .getByRole('link', { name: 'sample.pdf', exact: true }),
  ).toBeVisible()
})

test('un archivo que no se puede subir: la nota queda y el error lo dice, sin dejar guardar la misma nota otra vez', async ({
  page,
}) => {
  const bloc = await openBloc(page)
  await bloc.getByLabel('Nota nueva').fill('Nota con un archivo malo')
  await bloc.getByLabel('Elegir archivos para la nota').setInputFiles({
    name: 'virus.exe',
    mimeType: 'application/x-msdownload',
    buffer: Buffer.from('MZ'),
  })
  await bloc.getByLabel('Tipo de documento').selectOption({ index: 1 })
  await expect(bloc.getByText(/No se va a poder subir/)).toBeVisible()

  await bloc.getByRole('button', { name: 'Guardar nota' }).click()

  await expect(bloc.getByRole('alert')).toContainText('La nota se guardó, pero')
  await expect(bloc.getByRole('alert')).toContainText('virus.exe')
  // La nota ESTÁ en la lista y el campo se limpió: no hay nada que volver a guardar por reflejo.
  await expect(entryWith(bloc, 'Nota con un archivo malo')).toBeVisible()
  await expect(bloc.getByLabel('Nota nueva')).toHaveValue('')
  const facts = blocNotasFacts(fx.vehicle.id)
  expect(facts.notes).toEqual(['Nota con un archivo malo'])
  expect(facts.documents).toEqual([])
})

test('borrar una nota pide confirmación, avisa que los archivos no se borran, y el documento sigue', async ({
  page,
}) => {
  const bloc = await openBloc(page)
  await bloc.getByLabel('Nota nueva').fill('Nota con archivo')
  await bloc
    .getByLabel('Elegir archivos para la nota')
    .setInputFiles('e2e/fixtures/sample.pdf')
  await bloc.getByLabel('Tipo de documento').selectOption({ index: 1 })
  await bloc.getByRole('button', { name: 'Guardar nota' }).click()
  const entry = entryWith(bloc, 'Nota con archivo')
  await expect(entry.getByText('sample.pdf')).toBeVisible()

  await entry.getByRole('button', { name: /Borrar/ }).click()
  await expect(page.getByText(/NO se borran/)).toBeVisible()
  // Cancelar no borra.
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(entry).toBeVisible()
  expect(blocNotasFacts(fx.vehicle.id).deletedNotes).toBe(0)

  await entry.getByRole('button', { name: /Borrar/ }).click()
  await page.getByRole('button', { name: 'Borrar nota', exact: true }).click()
  await expect(entry).toHaveCount(0)

  const facts = blocNotasFacts(fx.vehicle.id)
  expect(facts.notes).toEqual([])
  expect(facts.deletedNotes).toBe(1)
  // El documento NO se borró.
  expect(facts.documents.map((d) => d.filename)).toEqual(['sample.pdf'])
})

test('dos pestañas: editar una nota que la otra ya borró muestra el error de la acción y la pantalla sigue entera', async ({
  page,
}) => {
  const bloc = await openBloc(page)
  await writeNote(bloc, 'Nota que se va')
  const entry = entryWith(bloc, 'Nota que se va')
  await expect(entry).toBeVisible()

  await entry.getByRole('button', { name: /Editar/ }).click()
  const editor = bloc.getByRole('form', { name: 'Editar la nota' })
  await editor.getByLabel('Texto de la nota').fill('Ya no existe')
  // La otra pestaña la borra.
  deleteNoteBehindTheApp(latestNoteId(fx.vehicle.id))
  await editor.getByRole('button', { name: 'Guardar', exact: true }).click()

  await expect(
    toast(page, 'No se guardó: la nota ya no existe o no la escribiste vos.'),
  ).toBeVisible()
  // La lista se volvió a leer: la nota ya no está y el bloc sigue ahí, usable.
  await expect(entryWith(bloc, 'Nota que se va')).toHaveCount(0)
  await expect(bloc.getByLabel('Nota nueva')).toBeVisible()
})

test('a 375 px el formulario cabe, sin scroll horizontal, y se maneja con el teclado', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const bloc = await openBloc(page)

  const field = bloc.getByLabel('Nota nueva')
  await field.focus()
  await page.keyboard.type('Escrita desde el teléfono')
  // Tab: contador no es foco; el siguiente es «Adjuntar archivo», y después «Guardar nota».
  await page.keyboard.press('Tab')
  await expect(
    bloc.getByRole('button', { name: 'Adjuntar archivo' }),
  ).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(bloc.getByRole('button', { name: 'Guardar nota' })).toBeFocused()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  await page.keyboard.press('Enter')
  await expect(entryWith(bloc, 'Escrita desde el teléfono')).toBeVisible()
})
