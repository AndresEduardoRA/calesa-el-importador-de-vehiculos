import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test'
import {
  ageRecovery,
  authSessionCountByEmail,
  authUserExists,
  cleanupInvitations,
  createAccount,
  profileRoleOf,
  setProfileBlocked,
} from './fixtures/db'
import { inviteViaUi, inviteePage } from './fixtures/invitation-ui'
import { loginAs } from './fixtures/login'
import { clearMailTo, inviteMail, mailSubjectsTo } from './fixtures/mail'

/**
 * Recuperar la contraseña y cambiarla desde /perfil (parte 4b de `auth`, docs/DECISIONES.md, 2026-11-06), contra el stack local:
 * «¿Olvidaste tu contraseña?» manda un enlace a Mailpit, la persona lo abre, elige una contraseña nueva y entra.
 *
 * Los correos llevan el nombre del proyecto (`chromium` / `movil`) para que los dos no choquen; las cuentas las crea el propio
 * spec (`createAccount`, con prefijo propio) y se borran antes y después: NO se muta la contraseña de ningún usuario del seed.
 *
 * Lo que NO se automatiza: el viaje real a Google (se simula una cuenta sin contraseña, `createAccount(email, '')`) y el SMTP de
 * producción.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const PREFIX = 'e2e-rec-'
const ADMIN = 'admin@importadora.bo'
const OLD = 'Vieja12345'
const NEW = 'Nueva98765'
const AUTH_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? ''
const API_KEY = process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? ''
const RECOVERY_SUBJECT =
  'Restablece tu contraseña del panel de El Importador de Vehículos'
const INVITE_SUBJECT = 'Te invitaron al panel de El Importador de Vehículos'

const emailFor = (project: string, tag: string) =>
  `${PREFIX}${project}-${tag}@example.com`

test.beforeEach(() => cleanupInvitations(PREFIX))
test.afterEach(() => cleanupInvitations(PREFIX))

/** «¿Olvidaste tu contraseña?» sin pasar por el login: pide el enlace y espera la confirmación. */
async function requestRecovery(page: Page, email: string): Promise<string> {
  await page.goto('/auth/recuperar')
  await page.getByLabel('Correo electrónico').fill(email)
  const submit = page.getByRole('button', { name: 'Enviar enlace' })
  await expect(submit).toBeEnabled()
  await submit.click()
  const confirmation = page.getByTestId('recovery-requested')
  await expect(confirmation).toBeVisible()
  return (await confirmation.textContent()) ?? ''
}

/** La pantalla de contraseña nueva: llena y envía. */
async function fillReset(page: Page, password: string, again = password) {
  await page.getByLabel('Nueva contraseña').fill(password)
  await page.getByLabel('Repítela').fill(again)
  const submit = page.getByRole('button', {
    name: /Guardar contraseña y entrar/,
  })
  await expect(submit).toBeEnabled()
  await submit.click()
}

/** Login por la interfaz con la contraseña que se diga (el `loginAs` de los fixtures sólo conoce la del seed). */
async function signIn(page: Page, email: string, password: string) {
  await page.goto('/auth/login')
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  const submit = page.getByRole('button', { name: 'Ingresar' })
  await expect(submit).toBeEnabled()
  await submit.click()
}

/** `POST /auth/v1/token?grant_type=password`: ¿sirve esa contraseña? (`invalid_credentials` = 400). */
async function passwordGrant(
  request: APIRequestContext,
  email: string,
  password: string,
) {
  return request.post(`${AUTH_URL}/auth/v1/token?grant_type=password`, {
    headers: { apikey: API_KEY },
    data: { email, password },
  })
}

test('1. recuperar desde el login y entrar con la contraseña nueva (la vieja deja de servir)', async ({
  page,
  browser,
  request,
}, testInfo) => {
  const email = emailFor(testInfo.project.name, 'uno')
  createAccount(email, OLD)
  await clearMailTo(request, email)

  // «¿Olvidaste tu contraseña?» lleva el correo que ya escribieron.
  await page.goto('/auth/login')
  await page.getByPlaceholder('tu@correo.com').fill(email)
  const forgot = page.getByTestId('forgot-password-link')
  await expect(forgot).toHaveAttribute('href', /email=/)
  await forgot.click()
  await expect(page).toHaveURL(/\/auth\/recuperar\?email=/)
  await expect(page.getByLabel('Correo electrónico')).toHaveValue(email)
  const send = page.getByRole('button', { name: 'Enviar enlace' })
  await expect(send).toBeEnabled()
  await send.click()
  await expect(page.getByTestId('recovery-requested')).toContainText(
    'Si el correo está registrado',
  )

  const { link, subject } = await inviteMail(request, email)
  expect(subject).toBe(RECOVERY_SUBJECT)
  expect(link).toContain('/auth/restablecer?token_hash=')
  expect(link).toContain('type=recovery')

  // El enlace se abre en OTRO navegador (sin la cookie de quien lo pidió): `token_hash` no depende de eso.
  const { context, page: reset } = await inviteePage(browser, testInfo.project)
  await reset.goto(link)
  await expect(
    reset.getByRole('heading', { name: 'Elige tu contraseña nueva' }),
  ).toBeVisible()

  // Débil y no coincidente: se rechazan SIN gastar el enlace (se vuelve a usar enseguida).
  await fillReset(reset, 'abc')
  await expect(reset.getByTestId('password-error')).toContainText(
    'al menos 8 caracteres',
  )
  await fillReset(reset, NEW, 'Otra12345')
  await expect(reset.getByTestId('password-error')).toContainText(
    'no coinciden',
  )

  // La misma que ya tiene: Auth la rechaza DESPUÉS de verificar, así que el formulario sigue en «sólo contraseña».
  await fillReset(reset, OLD)
  await expect(reset.getByTestId('password-error')).toContainText(
    'distinta de la actual',
  )
  await expect(reset.getByText('Tu enlace ya se usó')).toBeVisible()

  await fillReset(reset, NEW)
  await reset.waitForURL('**/dashboard')
  await context.close()

  // La vieja ya no sirve; la nueva sí, por la API y por la interfaz.
  expect((await passwordGrant(request, email, OLD)).status()).toBe(400)
  expect((await passwordGrant(request, email, NEW)).status()).toBe(200)
  const { context: again, page: login } = await inviteePage(
    browser,
    testInfo.project,
  )
  await signIn(login, email, NEW)
  await login.waitForURL('**/dashboard')
  await again.close()
})

test('2. un enlace usado o vencido dice que ya no sirve y deja pedir otro', async ({
  page,
  browser,
  request,
}, testInfo) => {
  const usedEmail = emailFor(testInfo.project.name, 'usado')
  const oldEmail = emailFor(testInfo.project.name, 'vencido')
  for (const e of [usedEmail, oldEmail]) {
    createAccount(e, OLD)
    await clearMailTo(request, e)
  }
  await requestRecovery(page, usedEmail)
  await requestRecovery(page, oldEmail)
  const usedLink = (await inviteMail(request, usedEmail)).link
  const oldLink = (await inviteMail(request, oldEmail)).link

  // Usado: la primera vez entra; la segunda, el enlace ya no sirve.
  const first = await inviteePage(browser, testInfo.project)
  await first.page.goto(usedLink)
  await fillReset(first.page, NEW)
  await first.page.waitForURL('**/dashboard')
  await first.context.close()

  const second = await inviteePage(browser, testInfo.project)
  await second.page.goto(usedLink)
  await fillReset(second.page, 'Otra98765')
  const dead = second.page.getByTestId('recovery-link-dead')
  await expect(dead).toBeVisible()
  await expect(dead).toContainText('venció o ya se usó')
  // A diferencia de la invitación, acá SÍ se puede pedir otro enlace.
  await dead.getByRole('link', { name: 'Pedir otro enlace' }).click()
  await expect(second.page).toHaveURL(/\/auth\/recuperar$/)
  await expect(
    second.page.getByRole('heading', { name: '¿Olvidaste tu contraseña?' }),
  ).toBeVisible()
  await second.context.close()

  // Vencido (una hora): tampoco sirve.
  ageRecovery(oldEmail, 2)
  const third = await inviteePage(browser, testInfo.project)
  await third.page.goto(oldLink)
  await fillReset(third.page, NEW)
  await expect(third.page.getByTestId('recovery-link-dead')).toBeVisible()
  await third.context.close()

  // Y si Auth ya redirigió con el error (`otp_expired`), ni siquiera se muestra el formulario.
  await page.goto(
    '/auth/restablecer?error=access_denied&error_code=otp_expired',
  )
  await expect(page.getByTestId('recovery-link-dead')).toBeVisible()
  await expect(page.getByLabel('Nueva contraseña')).toHaveCount(0)
})

test('3. correo inexistente, con invitación pendiente o revocada: la misma respuesta y NINGÚN correo', async ({
  page,
  browser,
  request,
}, testInfo) => {
  const p = testInfo.project.name
  const nadie = emailFor(p, 'nadie')
  const pendiente = emailFor(p, 'pendiente')
  const revocado = emailFor(p, 'revocado')
  const real = emailFor(p, 'real')
  createAccount(real, OLD)
  for (const e of [nadie, pendiente, revocado, real]) {
    await clearMailTo(request, e)
  }

  // El admin invita a dos personas; a una le retira la invitación. Ninguna llega a tener perfil.
  await loginAs(page, ADMIN)
  await inviteViaUi(page, pendiente, 'Asesor')
  await expect(page.getByTestId('invite-sent')).toContainText(pendiente)
  await page.getByRole('button', { name: 'Invitar a otra persona' }).click()
  await page.getByTestId('invite-email').fill(revocado)
  await page.getByTestId('invite-role').selectOption({ label: 'Asesor' })
  await page.getByTestId('invite-submit').click()
  await expect(page.getByTestId('invite-sent')).toContainText(revocado)
  await page.getByRole('button', { name: 'Listo' }).click()
  const row = page.locator(
    `[data-testid="pending-invitation"][data-email="${revocado}"]`,
  )
  await row.getByTestId('revoke-invitation').click()
  await page.getByRole('button', { name: 'Retirar', exact: true }).click()
  await expect(row).toHaveCount(0)
  expect(authUserExists(revocado)).toBe(false)
  // Cada invitación mandó SU correo (el de la revocada salió antes de retirarla).
  await inviteMail(request, pendiente)
  await inviteMail(request, revocado)

  // Ahora, desde un navegador sin sesión, se pide recuperar para los cuatro: el texto que ve la persona es idéntico.
  const { context, page: anon } = await inviteePage(browser, testInfo.project)
  const texts = [
    await requestRecovery(anon, nadie),
    await requestRecovery(anon, pendiente),
    await requestRecovery(anon, revocado),
    await requestRecovery(anon, real),
  ]
  expect(new Set(texts).size).toBe(1)
  await context.close()

  // Sólo la cuenta real recibe el enlace. El centinela llegó, así que los envíos (que corren después de la respuesta) ya pasaron.
  const mail = await inviteMail(request, real)
  expect(mail.subject).toBe(RECOVERY_SUBJECT)
  expect(await mailSubjectsTo(request, nadie)).toEqual([])
  expect(await mailSubjectsTo(request, pendiente)).toEqual([INVITE_SUBJECT])
  expect(await mailSubjectsTo(request, revocado)).toEqual([INVITE_SUBJECT])
  // Y no se creó nada: pedir recuperar no da de alta a nadie.
  expect(authUserExists(nadie)).toBe(false)
  expect(profileRoleOf(pendiente)).toBeNull()
})

test('4. pedidos repetidos: el botón espera con una cuenta atrás que sobrevive a recargar, y sólo sale un correo', async ({
  page,
  request,
}, testInfo) => {
  const email = emailFor(testInfo.project.name, 'repetido')
  createAccount(email, OLD)
  await clearMailTo(request, email)

  await requestRecovery(page, email)
  const wait = page.getByRole('button', { name: /Podrás pedir otro en \d+ s/ })
  await expect(wait).toBeVisible()
  await expect(wait).toBeDisabled()

  // Recargar no se salta la espera (queda en sessionStorage) y la confirmación sigue a la vista.
  await page.reload()
  await page.getByLabel('Correo electrónico').fill(email)
  await expect(
    page.getByRole('button', { name: /Podrás pedir otro en \d+ s/ }),
  ).toBeDisabled()
  await expect(page.getByTestId('recovery-requested')).toBeVisible()

  // Otro correo no espera: la cuenta atrás es por correo.
  await page.getByLabel('Correo electrónico').fill(`otro-${email}`)
  await expect(
    page.getByRole('button', { name: 'Enviar enlace' }),
  ).toBeEnabled()

  await inviteMail(request, email)
  expect(await mailSubjectsTo(request, email)).toHaveLength(1)
})

test('5. el invitado que cerró la pestaña sin guardar contraseña: recupera y entra', async ({
  page,
  browser,
  request,
}, testInfo) => {
  const email = emailFor(testInfo.project.name, 'invitado')
  await clearMailTo(request, email)

  await loginAs(page, ADMIN)
  await inviteViaUi(page, email, 'Asesor')
  await expect(page.getByTestId('invite-sent')).toContainText(email)
  const invite = await inviteMail(request, email)
  expect(invite.subject).toBe(INVITE_SUBJECT)

  // Acepta —verifica el enlace, que confirma el correo y crea el perfil— y cierra la pestaña sin guardar contraseña.
  const tokenHash = new URL(invite.link).searchParams.get('token_hash')
  const verified = await request.post(`${AUTH_URL}/auth/v1/verify`, {
    headers: { apikey: API_KEY },
    data: { type: 'invite', token_hash: tokenHash },
  })
  expect(verified.ok()).toBe(true)
  expect(profileRoleOf(email)).toBe('advisor')
  // Sin contraseña: no entra por ese lado (la 4a lo dejaba sólo con Google).
  expect((await passwordGrant(request, email, OLD)).status()).toBe(400)

  // Recupera: es una cuenta con perfil, así que el enlace sale.
  const { context, page: anon } = await inviteePage(browser, testInfo.project)
  await requestRecovery(anon, email)
  const recovery = await inviteMail(request, email, 2)
  expect(recovery.subject).toBe(RECOVERY_SUBJECT)
  await anon.goto(recovery.link)
  await fillReset(anon, NEW)
  await anon.waitForURL('**/dashboard')
  await context.close()

  expect((await passwordGrant(request, email, NEW)).status()).toBe(200)
})

test('6. un bloqueado que recupera su contraseña sigue cayendo en /bloqueado al entrar', async ({
  browser,
  request,
}, testInfo) => {
  const email = emailFor(testInfo.project.name, 'bloqueado')
  createAccount(email, OLD)
  setProfileBlocked(email, true)
  await clearMailTo(request, email)

  const { context, page } = await inviteePage(browser, testInfo.project)
  const text = await requestRecovery(page, email)
  expect(text).toContain('Si el correo está registrado')
  // El bloqueo no es un ban de Auth: tiene cuenta, así que el enlace sale.
  const { link } = await inviteMail(request, email)
  await page.goto(link)
  await fillReset(page, NEW)
  // Cambia la contraseña, pero no abre nada: `requireProfile()` lo manda a /bloqueado.
  await page.waitForURL('**/bloqueado')
  await expect(
    page.getByRole('heading', { name: 'Cuenta bloqueada' }),
  ).toBeVisible()
  await context.close()
})

test('7. un login fallido de alguien sin contraseña sugiere «¿Olvidaste tu contraseña?» sin decir si la cuenta existe; recuperar le crea una', async ({
  browser,
  request,
}, testInfo) => {
  const sinClave = emailFor(testInfo.project.name, 'sinclave')
  const inexistente = emailFor(testInfo.project.name, 'inexistente')
  createAccount(sinClave, '')
  await clearMailTo(request, sinClave)

  const { context, page } = await inviteePage(browser, testInfo.project)
  await signIn(page, sinClave, 'Cualquiera12345')
  const withAccount = await page.getByTestId('login-error').textContent()
  expect(withAccount).toContain('¿Olvidaste tu contraseña?')
  await signIn(page, inexistente, 'Cualquiera12345')
  const without = await page.getByTestId('login-error').textContent()
  // El mismo texto: no revela si la cuenta existe.
  expect(without).toBe(withAccount)

  // «Cualquiera de los dos»: quien nunca tuvo contraseña la crea por el mismo camino.
  await requestRecovery(page, sinClave)
  const { link } = await inviteMail(request, sinClave)
  await page.goto(link)
  await fillReset(page, NEW)
  await page.waitForURL('**/dashboard')
  await context.close()
  expect((await passwordGrant(request, sinClave, NEW)).status()).toBe(200)
})

test('8. cambiar desde /perfil: la contraseña vieja deja de servir y las otras sesiones quedan cerradas', async ({
  browser,
  request,
}, testInfo) => {
  const email = emailFor(testInfo.project.name, 'perfil')
  createAccount(email, OLD)

  // Tres sesiones: la que va a cambiar (A), otra en otro navegador (B) y una por la API (X).
  const a = await inviteePage(browser, testInfo.project)
  await signIn(a.page, email, OLD)
  await a.page.waitForURL('**/dashboard')
  const b = await inviteePage(browser, testInfo.project)
  await signIn(b.page, email, OLD)
  await b.page.waitForURL('**/dashboard')
  const x = (await (await passwordGrant(request, email, OLD)).json()) as {
    refresh_token: string
  }
  expect(authSessionCountByEmail(email)).toBe(3)

  await a.page.goto('/perfil')
  const form = a.page.getByTestId('password-form')
  await expect(form).toBeVisible()
  const change = form.getByRole('button', { name: 'Cambiar contraseña' })
  await expect(change).toBeEnabled()

  // Con la actual equivocada no cambia nada.
  await a.page
    .getByLabel('Contraseña actual', { exact: true })
    .fill('Equivocada1')
  await a.page.getByLabel('Contraseña nueva').fill(NEW)
  await a.page.getByLabel('Repítela').fill(NEW)
  await change.click()
  await expect(a.page.getByTestId('password-error')).toContainText(
    'no es correcta',
  )
  await expect(a.page.getByTestId('password-error')).toContainText(
    'enlace por correo',
  )
  expect(authSessionCountByEmail(email)).toBe(3)

  // La nueva igual a la actual se rechaza antes de tocar Auth.
  await a.page.getByLabel('Contraseña actual', { exact: true }).fill(OLD)
  await a.page.getByLabel('Contraseña nueva').fill(OLD)
  await a.page.getByLabel('Repítela').fill(OLD)
  await change.click()
  await expect(a.page.getByTestId('password-error')).toContainText(
    'distinta de la actual',
  )

  // Con la actual buena cambia, y deja abierta sólo la sesión que lo hizo (la de la comprobación también se cerró).
  await a.page.getByLabel('Contraseña nueva').fill(NEW)
  await a.page.getByLabel('Repítela').fill(NEW)
  await change.click()
  await expect(a.page.getByText('Contraseña actualizada')).toBeVisible()
  await expect.poll(() => authSessionCountByEmail(email)).toBe(1)

  expect((await passwordGrant(request, email, OLD)).status()).toBe(400)
  expect((await passwordGrant(request, email, NEW)).status()).toBe(200)
  // La sesión de la API ya no se puede refrescar.
  const refresh = await request.post(
    `${AUTH_URL}/auth/v1/token?grant_type=refresh_token`,
    {
      headers: { apikey: API_KEY },
      data: { refresh_token: x.refresh_token },
    },
  )
  expect(refresh.status()).toBeGreaterThanOrEqual(400)

  // A sigue entrando. B ya no tiene sesión (la fila de `auth.sessions` se borró, arriba), pero su JWT, ya emitido, vale hasta
  // `jwt_expiry` (≤ 1 h; docs/DECISIONES.md, «Identidad por claims»): lo inmediato es el refresh token, no la navegación.
  await a.page.reload()
  await expect(a.page).toHaveURL(/\/perfil/)
  await a.context.close()
  await b.context.close()
})

test('9. desde /perfil, quien no tiene contraseña (o no la recuerda) se manda un enlace por correo', async ({
  browser,
  request,
}, testInfo) => {
  const email = emailFor(testInfo.project.name, 'enlace')
  createAccount(email, '')
  await clearMailTo(request, email)

  // Una cuenta sin contraseña entra a la app con una sesión de Auth (la que dejó Google); acá se arma con una recuperación.
  const seed = await inviteePage(browser, testInfo.project)
  await requestRecovery(seed.page, email)
  await seed.page.goto((await inviteMail(request, email)).link)
  await fillReset(seed.page, NEW)
  await seed.page.waitForURL('**/dashboard')
  await seed.context.close()

  const { context, page } = await inviteePage(browser, testInfo.project)
  await signIn(page, email, NEW)
  await page.waitForURL('**/dashboard')
  await page.goto('/perfil')
  const send = page.getByTestId('send-password-link')
  await expect(send).toBeEnabled()
  await send.click()
  await expect(
    page.getByRole('button', { name: /Podrás pedir otro en \d+ s/ }),
  ).toBeDisabled()
  await expect(page.getByText(`Te enviamos un enlace a ${email}`)).toBeVisible()

  const mail = await inviteMail(request, email, 2)
  expect(mail.subject).toBe(RECOVERY_SUBJECT)
  expect(mail.link).toContain('/auth/restablecer?token_hash=')
  await context.close()
})

test('10. las pantallas nuevas caben en la pantalla, también en el celular', async ({
  browser,
  request,
}, testInfo) => {
  const email = emailFor(testInfo.project.name, 'pantallas')
  createAccount(email, OLD)
  await clearMailTo(request, email)

  const { context, page } = await inviteePage(browser, testInfo.project)

  async function fits(name: string) {
    const { scroll, inner } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }))
    expect(scroll, `${name}: scroll horizontal`).toBeLessThanOrEqual(inner)
  }

  await page.goto('/auth/login')
  await expect(page.getByTestId('forgot-password-link')).toBeVisible()
  await fits('login')

  await page.goto('/auth/recuperar')
  await expect(
    page.getByRole('heading', { name: '¿Olvidaste tu contraseña?' }),
  ).toBeVisible()
  await fits('recuperar')
  await requestRecovery(page, email)
  await fits('recuperar (con la confirmación y la cuenta atrás)')

  await page.goto('/auth/restablecer?token_hash=x&type=recovery')
  await expect(page.getByLabel('Nueva contraseña')).toBeVisible()
  await fits('restablecer')
  await page.goto('/auth/restablecer')
  await expect(page.getByTestId('recovery-link-dead')).toBeVisible()
  await fits('restablecer (enlace muerto)')

  await signIn(page, email, OLD)
  await page.waitForURL('**/dashboard')
  await page.goto('/perfil')
  await expect(page.getByTestId('password-form')).toBeVisible()
  await expect(page.getByTestId('send-password-link')).toBeVisible()
  await fits('perfil')
  await context.close()
})
