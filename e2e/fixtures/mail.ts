import { expect, type APIRequestContext } from '@playwright/test'

import { URL_MAILPIT } from './stack'

/**
 * El correo de prueba del stack local (Mailpit, el contenedor `supabase_inbucket_<proyecto>`): el de este árbol
 * (`stackLocal()`), así que en la principal es `http://127.0.0.1:54344` (`supabase/config.toml`, `[local_smtp] port`)
 * y en un carril, el suyo. Su API: `/api/v1/search?query=to:<correo>` (más reciente primero) y `/api/v1/message/<id>`.
 */
const MAIL_URL = process.env['MAILPIT_URL'] ?? URL_MAILPIT

interface MailSummary {
  ID: string
  Subject: string
}

async function mailsTo(
  request: APIRequestContext,
  to: string,
): Promise<MailSummary[]> {
  const res = await request.get(
    `${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`,
  )
  expect(res.ok(), `Mailpit no contestó en ${MAIL_URL}`).toBe(true)
  const body = (await res.json()) as { messages?: MailSummary[] }
  return body.messages ?? []
}

/** Vacía el buzón de un correo: cada spec parte sin correos viejos. */
export async function clearMailTo(
  request: APIRequestContext,
  to: string,
): Promise<void> {
  await request.delete(
    `${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`,
  )
}

/** Los asuntos de los correos que recibió una dirección (el más reciente primero). Para afirmar «no salió nada». */
export async function mailSubjectsTo(
  request: APIRequestContext,
  to: string,
): Promise<string[]> {
  return (await mailsTo(request, to)).map((m) => m.Subject)
}

/**
 * El enlace del correo (de invitación o de recuperación de contraseña: los dos llevan `token_hash`) más reciente para `to`,
 * esperando a que haya al menos `nth` correos (un reenvío, o un correo de otro tipo, es el segundo). Devuelve la URL tal cual
 * la manda la plantilla (`…/auth/invitacion?token_hash=…&type=invite` o `…/auth/restablecer?token_hash=…&type=recovery`) y el
 * asunto.
 */
export async function inviteMail(
  request: APIRequestContext,
  to: string,
  nth = 1,
): Promise<{ link: string; subject: string }> {
  let summary: MailSummary | undefined
  await expect
    .poll(
      async () => {
        const mails = await mailsTo(request, to)
        summary = mails[0]
        return mails.length
      },
      { message: `esperando el correo ${nth} para ${to}`, timeout: 15_000 },
    )
    .toBeGreaterThanOrEqual(nth)

  const res = await request.get(`${MAIL_URL}/api/v1/message/${summary!.ID}`)
  const msg = (await res.json()) as { HTML: string; Subject: string }
  const match = /href="([^"]*token_hash=[^"]*)"/.exec(msg.HTML)
  expect(match, 'el correo no trae el enlace con token_hash').not.toBeNull()
  return {
    link: (match![1] as string).replace(/&amp;/g, '&'),
    subject: msg.Subject,
  }
}
