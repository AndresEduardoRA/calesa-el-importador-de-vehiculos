import { createHash, timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'
import { isNotificationVisible } from '@/features/notificaciones/lib/notification-visibility'

export const dynamic = 'force-dynamic'

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com',
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!,
)

// `!==` sobre strings corta en el primer byte distinto y filtra el prefijo
// del secreto por timing. Se digiere primero (SHA-256) para que además la
// longitud del buffer no diga nada de la longitud real del secreto.
function secretosCoinciden(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest()
  const hashB = createHash('sha256').update(b).digest()
  return timingSafeEqual(hashA, hashB)
}

/**
 * POST /api/push/webhook
 *
 * Llamado por Supabase Database Webhook cuando se inserta una fila en
 * la tabla `notifications`. Envía una Web Push a todas las suscripciones
 * registradas para el `recipient_id`.
 *
 * Esta ruta está exenta del gate de sesión de `src/proxy.ts` (la llama
 * `pg_net`, que no manda cookies) — ver `PUBLIC_PATHS` en
 * `src/lib/supabase/session.ts`. Por eso el `x-push-secret` de abajo es la
 * única autenticación real: sin `PUSH_WEBHOOK_SECRET` configurada, la ruta
 * tiene que fallar CERRADA (rechazar todo), no abierta.
 *
 * Configurar en Supabase Dashboard → Database → Webhooks:
 *   - Table: notifications, Event: INSERT
 *   - URL: {NEXT_PUBLIC_SITE_URL}/api/push/webhook
 *   - HTTP headers: x-push-secret: {PUSH_WEBHOOK_SECRET}
 */
export async function POST(req: NextRequest) {
  const esperado = process.env.PUSH_WEBHOOK_SECRET
  if (!esperado) {
    console.error(
      '[push/webhook] PUSH_WEBHOOK_SECRET no está configurada — rechazando la request',
    )
    return NextResponse.json({ error: 'Not configured' }, { status: 500 })
  }

  const recibido = req.headers.get('x-push-secret')
  if (!recibido || !secretosCoinciden(recibido, esperado)) {
    console.error('[push/webhook] x-push-secret ausente o inválido')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  let payload: { record?: Record<string, unknown> }
  try {
    payload = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const notification = payload.record
  if (!notification?.recipient_id) {
    return NextResponse.json({ ok: true }) // nada que hacer
  }

  // Lo retirado (el aviso de llegada estimada de embarque, y lo que apunta a la
  // entidad congelada `shipments`) no debe reaparecer por fuera de la app como
  // una notificación del sistema. El aviso de plazo de tributos sí sale.
  if (
    !isNotificationVisible({
      type: String(notification.type ?? ''),
      ref_table:
        typeof notification.ref_table === 'string'
          ? notification.ref_table
          : null,
    })
  ) {
    return NextResponse.json({ ok: true })
  }

  const supabase = createAdminClient()
  const { data: subs } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('user_id', String(notification.recipient_id))

  if (!subs?.length) {
    return NextResponse.json({ ok: true })
  }

  const pushPayload = JSON.stringify({
    title: (notification.title as string) ?? 'Nueva notificación',
    body: (notification.body as string | null) ?? undefined,
    type: (notification.type as string | null) ?? undefined,
    ref_table: (notification.ref_table as string | null) ?? undefined,
    ref_id: (notification.ref_id as string | null) ?? undefined,
  })

  const results = await Promise.allSettled(
    subs.map((sub) =>
      webpush
        .sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          pushPayload,
        )
        .catch(async (err: { statusCode?: number }) => {
          // 410 Gone = suscripción expiró → limpiar
          if (err?.statusCode === 410) {
            await supabase
              .from('push_subscriptions')
              .delete()
              .eq('endpoint', sub.endpoint)
          }
          throw err
        }),
    ),
  )

  const sent = results.filter((r) => r.status === 'fulfilled').length
  const failed = results.filter((r) => r.status === 'rejected').length
  return NextResponse.json({ ok: true, sent, failed })
}
