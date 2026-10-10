import { NextResponse } from 'next/server'
import webpush from 'web-push'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'

export const dynamic = 'force-dynamic'

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com',
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!,
)

/**
 * POST /api/push/test
 *
 * Le manda al propio usuario autenticado una Web Push de prueba, a todas sus
 * suscripciones. Existe para que alguien pueda confirmar que las
 * notificaciones le llegan al teléfono sin depender de que ocurra un evento
 * real (un lead nuevo, un cambio de estado) — que es la única forma que había
 * antes de comprobarlo.
 *
 * A diferencia de `/api/push/webhook`, esta ruta la llama el propio browser
 * del usuario (con cookies de sesión), así que pasa por el gate normal de
 * `src/proxy.ts` y no necesita un secreto aparte.
 */
export async function POST() {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('user_id', user.id)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (!subs?.length) {
    return NextResponse.json(
      { error: 'No hay suscripciones activas para tu usuario.' },
      { status: 404 },
    )
  }

  const payload = JSON.stringify({
    title: 'Notificación de prueba',
    body: 'Si ves esto, las notificaciones push están funcionando.',
  })

  const results = await Promise.allSettled(
    subs.map((sub) =>
      webpush
        .sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
        )
        .catch(async (err: { statusCode?: number }) => {
          // 410 Gone = suscripción expiró → limpiar, igual que el webhook real.
          if (err?.statusCode === 410) {
            await supabase
              .from('push_subscriptions')
              .delete()
              .eq('user_id', user.id)
              .eq('endpoint', sub.endpoint)
          }
          throw err
        }),
    ),
  )

  const sent = results.filter((r) => r.status === 'fulfilled').length
  const failed = results.filter((r) => r.status === 'rejected').length

  if (sent === 0) {
    return NextResponse.json(
      { error: 'No se pudo entregar a ningún dispositivo.', failed },
      { status: 502 },
    )
  }
  return NextResponse.json({ ok: true, sent, failed })
}
