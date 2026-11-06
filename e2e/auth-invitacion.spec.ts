import {
  expect,
  test,
  type Browser,
  type FullProject,
  type Page,
} from '@playwright/test'
import {
  ageInvitation,
  authUserExists,
  cleanupInvitations,
  invitationFacts,
  profileRoleOf,
} from './fixtures/db'
import { loginAs } from './fixtures/login'
import { clearMailTo, inviteMail } from './fixtures/mail'

/**
 * Alta sólo por invitación (docs/DECISIONES.md, 2026-11-06), contra el stack local: el admin invita desde Equipo, el correo
 * llega a Mailpit, la persona abre el enlace, fija su contraseña y entra con el rol elegido.
 *
 * Los correos llevan el nombre del proyecto (`chromium` / `movil`) para que los dos no choquen en el índice único de
 * invitaciones pendientes; todo lo que crea un test se borra antes y después (`cleanupInvitations`).
 *
 * Lo que NO se automatiza: el viaje real a Google. Se cubre lo que depende de nosotros: `enable_signup = false` (el signup
 * público da `signup_disabled`) y el callback que traduce ese error a «no invitado» (casos 6 y 7).
 */
test.use({ storageState: { cookies: [], origins: [] } })

const PREFIX = 'e2e-inv-'
const ADMIN = 'admin@importadora.bo'
const STRONG = 'Clave12345'
const AUTH_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? ''
const API_KEY = process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? ''

const emailFor = (project: string, tag: string) =>
  `${PREFIX}${project}-${tag}@example.com`

test.beforeEach(() => cleanupInvitations(PREFIX))
test.afterEach(() => cleanupInvitations(PREFIX))

/** El admin invita desde Equipo, por la interfaz. Deja la ventana en «invitación enviada». */
async function inviteViaUi(page: Page, email: string, roleName: string) {
  await page.goto('/configuracion/equipo')
  await page.getByTestId('invite-person').click()
  await page.getByTestId('invite-email').fill(email)
  await page.getByTestId('invite-role').selectOption({ label: roleName })
  await page.getByTestId('invite-submit').click()
}

/** Un navegador aparte (sin la sesión del admin), con la misma forma de pantalla que el proyecto. */
async function inviteePage(browser: Browser, project: FullProject) {
  const use = project.use
  const context = await browser.newContext({
    ...(use.baseURL ? { baseURL: use.baseURL } : {}),
    ...(use.viewport ? { viewport: use.viewport } : {}),
    ...(use.isMobile != null ? { isMobile: use.isMobile } : {}),
    ...(use.hasTouch != null ? { hasTouch: use.hasTouch } : {}),
    storageState: { cookies: [], origins: [] },
  })
  return { context, page: await context.newPage() }
}

async function setPassword(page: Page, password: string, again = password) {
  await page.getByLabel('Elige tu contraseña').fill(password)
  await page.getByLabel('Repítela').fill(again)
  const submit = page.getByRole('button', {
    name: /Guardar contraseña y entrar/,
  })
  await expect(submit).toBeEnabled()
  await submit.click()
}

test('1. el admin invita como «Admin»: llega el correo, se fija la contraseña y entra con ese rol', async ({
  page,
  browser,
  request,
}, testInfo) => {
  const email = emailFor(testInfo.project.name, 'uno')
  await clearMailTo(request, email)

  await loginAs(page, ADMIN)
  await inviteViaUi(page, email, 'Admin')
  await expect(page.getByTestId('invite-sent')).toContainText(email)
  expect(invitationFacts(email)).toMatchObject({
    status: 'pending',
    role: 'admin',
  })
  // Todavía no hay perfil: no entra a la cola de la web ni aparece en Equipo hasta aceptar.
  expect(profileRoleOf(email)).toBeNull()

  const { link, subject } = await inviteMail(request, email)
  expect(subject).toBe('Te invitaron al panel de El Importador de Vehículos')

  const { context, page: invitee } = await inviteePage(
    browser,
    testInfo.project,
  )
  await invitee.goto(link)
  await expect(
    invitee.getByRole('heading', { name: 'Bienvenido al panel' }),
  ).toBeVisible()

  // Débil y no coincidente: se rechazan SIN gastar el enlace (se vuelve a usar enseguida).
  await setPassword(invitee, 'abc')
  await expect(invitee.getByTestId('password-error')).toContainText(
    'al menos 8 caracteres',
  )
  await setPassword(invitee, STRONG, 'Otra12345')
  await expect(invitee.getByTestId('password-error')).toContainText(
    'no coinciden',
  )

  await setPassword(invitee, STRONG)
  await invitee.waitForURL('**/dashboard')
  expect(profileRoleOf(email)).toBe('admin')
  expect(invitationFacts(email)).toMatchObject({
    status: 'accepted',
    role: 'admin',
  })
  await context.close()

  // Y desde entonces entra con correo y contraseña.
  const { context: again, page: login } = await inviteePage(
    browser,
    testInfo.project,
  )
  await login.goto('/auth/login')
  await login.getByPlaceholder('tu@correo.com').fill(email)
  await login.getByPlaceholder('••••••••').fill(STRONG)
  const enter = login.getByRole('button', { name: 'Ingresar' })
  await expect(enter).toBeEnabled()
  await enter.click()
  await login.waitForURL('**/dashboard')
  await again.close()
})

test('2. un enlace ya usado o vencido dice que ya no sirve, sin forma de pedir otro', async ({
  page,
  browser,
  request,
}, testInfo) => {
  const usedEmail = emailFor(testInfo.project.name, 'usado')
  const oldEmail = emailFor(testInfo.project.name, 'vencido')
  await clearMailTo(request, usedEmail)
  await clearMailTo(request, oldEmail)

  await loginAs(page, ADMIN)
  await inviteViaUi(page, usedEmail, 'Asesor')
  await expect(page.getByTestId('invite-sent')).toBeVisible()
  await page.getByRole('button', { name: 'Invitar a otra persona' }).click()
  await page.getByTestId('invite-email').fill(oldEmail)
  await page.getByTestId('invite-role').selectOption({ label: 'Asesor' })
  await page.getByTestId('invite-submit').click()
  await expect(page.getByTestId('invite-sent')).toContainText(oldEmail)

  // Usado: la primera vez entra; la segunda, el enlace ya no sirve.
  const used = (await inviteMail(request, usedEmail)).link
  const first = await inviteePage(browser, testInfo.project)
  await first.page.goto(used)
  await setPassword(first.page, STRONG)
  await first.page.waitForURL('**/dashboard')
  await first.context.close()

  const second = await inviteePage(browser, testInfo.project)
  await second.page.goto(used)
  await setPassword(second.page, STRONG)
  const dead = second.page.getByTestId('invitation-link-dead')
  await expect(dead).toBeVisible()
  await expect(dead).toContainText('Pídele al administrador')
  // Sin botón para pedir otro enlace: sólo se puede volver al inicio de sesión.
  await expect(dead.getByRole('button')).toHaveCount(0)
  await second.context.close()

  // Vencido (una hora): la fila de Equipo lo dice, y el enlace tampoco sirve.
  ageInvitation(oldEmail, 2)
  await page.goto('/configuracion/equipo')
  const row = page.locator(
    `[data-testid="pending-invitation"][data-email="${oldEmail}"]`,
  )
  await expect(row).toContainText('Enlace vencido')
  const expired = (await inviteMail(request, oldEmail)).link
  const third = await inviteePage(browser, testInfo.project)
  await third.page.goto(expired)
  await setPassword(third.page, STRONG)
  await expect(third.page.getByTestId('invitation-link-dead')).toBeVisible()
  expect(profileRoleOf(oldEmail)).toBeNull()
  await third.context.close()
})

test('3. un rol que el invitador no domina se rechaza en el servidor, no sólo se esconde', async ({
  page,
  request,
}, testInfo) => {
  const email = emailFor(testInfo.project.name, 'dueno')
  await loginAs(page, ADMIN)
  await page.goto('/configuracion/equipo')
  await page.getByTestId('invite-person').click()
  // En la interfaz: la opción «Dueño» está deshabilitada para el admin.
  await expect(
    page.getByTestId('invite-role').locator('option', { hasText: 'Dueño' }),
  ).toBeDisabled()
  await page.keyboard.press('Escape')

  test.skip(testInfo.project.name === 'movil', 'sólo API, igual en móvil')

  // En el servidor: con el JWT del admin, la RPC da 42501 (403) y no crea nada.
  const token = (await (
    await request.post(`${AUTH_URL}/auth/v1/token?grant_type=password`, {
      headers: { apikey: API_KEY },
      data: { email: ADMIN, password: 'password123' },
    })
  ).json()) as { access_token: string }
  const headers = {
    apikey: API_KEY,
    Authorization: `Bearer ${token.access_token}`,
  }
  const roles = (await (
    await request.get(`${AUTH_URL}/rest/v1/roles?select=id,key&key=eq.owner`, {
      headers,
    })
  ).json()) as { id: string }[]
  const res = await request.post(
    `${AUTH_URL}/rest/v1/rpc/team_invitation_create`,
    {
      headers,
      data: { p_email: email, p_role_id: roles[0]!.id },
    },
  )
  expect(res.status()).toBe(403)
  expect(((await res.json()) as { code: string }).code).toBe('42501')
  expect(invitationFacts(email)).toBeNull()
})

test('4. revocar retira la invitación y deja el enlace inservible; reenviar invalida el enlace anterior', async ({
  page,
  browser,
  request,
}, testInfo) => {
  const revokeEmail = emailFor(testInfo.project.name, 'revocar')
  const resendEmail = emailFor(testInfo.project.name, 'reenviar')
  await clearMailTo(request, revokeEmail)
  await clearMailTo(request, resendEmail)

  await loginAs(page, ADMIN)
  await inviteViaUi(page, revokeEmail, 'Asesor')
  await expect(page.getByTestId('invite-sent')).toBeVisible()
  await page.getByRole('button', { name: 'Invitar a otra persona' }).click()
  await page.getByTestId('invite-email').fill(resendEmail)
  await page.getByTestId('invite-role').selectOption({ label: 'Asesor' })
  await page.getByTestId('invite-submit').click()
  await expect(page.getByTestId('invite-sent')).toContainText(resendEmail)
  await page.getByRole('button', { name: 'Listo' }).click()

  // Revocar: la fila se va, el usuario de auth se borra y el enlace ya no sirve.
  const revokedLink = (await inviteMail(request, revokeEmail)).link
  const revokeRow = page.locator(
    `[data-testid="pending-invitation"][data-email="${revokeEmail}"]`,
  )
  await expect(revokeRow).toBeVisible()
  await revokeRow.getByTestId('revoke-invitation').click()
  await page.getByRole('button', { name: 'Retirar', exact: true }).click()
  await expect(revokeRow).toHaveCount(0)
  expect(invitationFacts(revokeEmail)).toMatchObject({ status: 'revoked' })
  expect(authUserExists(revokeEmail)).toBe(false)
  const gone = await inviteePage(browser, testInfo.project)
  await gone.page.goto(revokedLink)
  await setPassword(gone.page, STRONG)
  await expect(gone.page.getByTestId('invitation-link-dead')).toBeVisible()
  await gone.context.close()

  // Reenviar: llega un segundo correo; el primer enlace deja de servir y el segundo entra.
  const firstLink = (await inviteMail(request, resendEmail)).link
  const resendRow = page.locator(
    `[data-testid="pending-invitation"][data-email="${resendEmail}"]`,
  )
  await resendRow.getByTestId('resend-invitation').click()
  await expect(page.getByRole('status')).toContainText('Invitación reenviada')
  const secondLink = (await inviteMail(request, resendEmail, 2)).link
  expect(secondLink).not.toBe(firstLink)
  expect(invitationFacts(resendEmail)).toMatchObject({
    status: 'pending',
    sendCount: 2,
  })

  const old = await inviteePage(browser, testInfo.project)
  await old.page.goto(firstLink)
  await setPassword(old.page, STRONG)
  await expect(old.page.getByTestId('invitation-link-dead')).toBeVisible()
  await old.context.close()

  const fresh = await inviteePage(browser, testInfo.project)
  await fresh.page.goto(secondLink)
  await setPassword(fresh.page, STRONG)
  await fresh.page.waitForURL('**/dashboard')
  expect(profileRoleOf(resendEmail)).toBe('advisor')
  await fresh.context.close()
})

test('5. invitar a quien ya tiene cuenta (activa o bloqueada) se rechaza con un mensaje', async ({
  page,
}) => {
  await loginAs(page, ADMIN)

  await inviteViaUi(page, 'asesor1@importadora.bo', 'Asesor')
  await expect(page.getByTestId('invite-error')).toContainText(
    'ya tiene una cuenta activa',
  )

  await page.getByTestId('invite-email').fill('bloqueado@importadora.bo')
  await page.getByTestId('invite-submit').click()
  await expect(page.getByTestId('invite-error')).toContainText('está bloqueada')
  await expect(page.getByTestId('invite-error')).toContainText('Desbloquéala')
})

test('6. el alta pública está cerrada: signup con la clave pública da signup_disabled y no crea nada', async ({
  request,
}, testInfo) => {
  test.skip(testInfo.project.name === 'movil', 'sólo API, igual en móvil')
  const email = emailFor(testInfo.project.name, 'signup')
  const res = await request.post(`${AUTH_URL}/auth/v1/signup`, {
    headers: { apikey: API_KEY },
    data: { email, password: STRONG },
  })
  expect(res.status()).toBe(422)
  expect(((await res.json()) as { error_code: string }).error_code).toBe(
    'signup_disabled',
  )
  expect(authUserExists(email)).toBe(false)
})

test('7. Google con un correo no invitado vuelve a /auth/login con el mensaje de «no invitado»', async ({
  page,
}) => {
  // Lo que Auth devuelve al callback cuando `enable_signup = false` rechaza el alta de Google.
  await page.goto(
    '/auth/callback?error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed+for+this+instance',
  )
  await page.waitForURL('**/auth/login?error=no-invitado')
  await expect(page.getByTestId('login-error')).toContainText(
    'Ese correo no tiene acceso al panel',
  )
  await expect(page.getByTestId('login-error')).toContainText(
    'sólo por invitación: pídele una al administrador',
  )

  // Cualquier otro fallo del callback: mensaje genérico, no el de «no invitado».
  await page.goto(
    '/auth/callback?error=server_error&error_code=unexpected_failure',
  )
  await page.waitForURL('**/auth/login?error=auth')
  await expect(page.getByText('No se pudo iniciar sesión')).toBeVisible()
})
