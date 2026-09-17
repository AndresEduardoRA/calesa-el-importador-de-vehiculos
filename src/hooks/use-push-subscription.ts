'use client'

import { useEffect, useState, useCallback } from 'react'

/**
 * Siete estados excluyentes entre sí, cada uno con su propio texto en
 * `push-status.tsx` — no hay un "no sé": todo lo que puede pasarle a un
 * usuario real (navegador sin soporte, iPhone sin instalar como PWA, permiso
 * sin pedir, permiso denegado, activo, error al suscribirse, o el navegador
 * mismo sin poder hablar con su push service) tiene que caer en uno de
 * estos, nunca quedar mudo en un `title`.
 *
 * `browser-error` es distinto de `error`: `error` es "algo de nuestro lado
 * falló" (sin service worker, VAPID mal configurada, el servidor rechazó la
 * suscripción) y tiene sentido reintentar. `browser-error` es "este
 * navegador no puede", ver `isBrowserPushServiceError` — reintentar ahí no
 * cambia nada, así que `push-status.tsx` no le pone botón.
 */
type PushState =
  | 'unsupported'
  | 'ios-unsupported'
  | 'denied'
  | 'unsubscribed'
  | 'subscribed'
  | 'error'
  | 'browser-error'
  | 'loading'

type TestState = 'idle' | 'sending' | 'sent' | 'error'

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const arr = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    arr[i] = raw.charCodeAt(i)
  }
  return arr.buffer
}

/**
 * iPadOS se anuncia como Mac en el UA salvo por `maxTouchPoints`. Sin ese
 * chequeo un iPad quedaría clasificado como "navegador de escritorio sin
 * soporte" en vez de "iPadOS sin la PWA instalada", que es el mensaje
 * correcto y accionable.
 */
export function isIOS(): boolean {
  if (typeof navigator === 'undefined') {
    return false
  }
  const ua = navigator.userAgent
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
  )
}

/**
 * `navigator.serviceWorker.ready` no resuelve nunca si nadie llegó a registrar
 * un service worker (el registro vive en `UpdateBanner`, tras el flag
 * `NEXT_PUBLIC_ENABLE_SW`). Sin un límite, el hook se quedaría en `'loading'`
 * indefinidamente y el toggle aparecería deshabilitado sin explicación.
 */
function swReady(timeoutMs = 5000): Promise<ServiceWorkerRegistration | null> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), timeoutMs)
    }),
  ])
}

const NO_SW =
  'No se encontró el service worker activo. Recargá la página e intentá de nuevo; si persiste, es un problema del lado del servidor.'

/**
 * Chromium empaquetado sin las claves de Google API (Snap, Flatpak, algunos
 * repos de distro Linux) hace fallar `pushManager.subscribe()` con un
 * `DOMException` cuyo `name` es `'AbortError'` y cuyo `message` es
 * literalmente "Registration failed - push service error", aunque permiso,
 * service worker y VAPID estén perfectos — comprobado en producción:
 * mismo build, mismo VAPID, misma cuenta, funciona desde el teléfono y desde
 * otro navegador. Es el único fallo de `subscribe()` que llega como
 * `DOMException` con ese texto puntual: los fallos de nuestro código (sin
 * service worker, VAPID faltante, servidor que rechaza) siempre son
 * `new Error(...)`, nunca `DOMException`, así que el chequeo no los confunde.
 * Otros `AbortError` reales del navegador (SW inactivo, sin conexión al
 * daemon de push del sistema) traen un texto distinto y caen en el `error`
 * genérico — a propósito: no hay evidencia de que esos también sean
 * "el navegador, no la app".
 */
function isBrowserPushServiceError(e: unknown): e is DOMException {
  return (
    e instanceof DOMException &&
    e.name === 'AbortError' &&
    /push service/i.test(e.message)
  )
}

export function usePushSubscription() {
  const [state, setState] = useState<PushState>('loading')
  const [error, setError] = useState<string | null>(null)
  const [testState, setTestState] = useState<TestState>('idle')
  const [testMessage, setTestMessage] = useState<string | null>(null)

  useEffect(() => {
    // Detección de soporte del navegador al montar: no hay prop de la que
    // derivar este estado (SSR no tiene navigator/Notification/PushManager).
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState(isIOS() ? 'ios-unsupported' : 'unsupported')
      return
    }
    if (Notification.permission === 'denied') {
      setState('denied')
      return
    }
    swReady().then((reg) => {
      if (!reg) {
        setState('error')
        setError(NO_SW)
        return
      }
      reg.pushManager.getSubscription().then((sub) => {
        setState(sub ? 'subscribed' : 'unsubscribed')
      })
    })
  }, [])

  const subscribe = useCallback(async () => {
    if (!('serviceWorker' in navigator)) {
      return
    }
    setState('loading')
    setError(null)
    setTestState('idle')
    setTestMessage(null)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'unsubscribed')
        return
      }
      const reg = await swReady()
      if (!reg) {
        throw new Error(NO_SW)
      }
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
      if (!vapidKey) {
        throw new Error('Falta NEXT_PUBLIC_VAPID_PUBLIC_KEY en el build.')
      }

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      })

      const json = sub.toJSON()
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
        }),
      })
      // Sin este chequeo, un 401/500 dejaba el estado en 'subscribed' aunque la
      // suscripción no se hubiera guardado: el usuario creía estar suscrito y
      // nunca recibía nada.
      if (!res.ok) {
        await sub.unsubscribe().catch(() => {})
        throw new Error(`El servidor rechazó la suscripción (${res.status}).`)
      }

      setState('subscribed')
    } catch (e) {
      if (isBrowserPushServiceError(e)) {
        setError(e.message)
        setState('browser-error')
        return
      }
      setError(e instanceof Error ? e.message : 'No se pudo activar el push.')
      setState('error')
    }
  }, [])

  const unsubscribe = useCallback(async () => {
    if (!('serviceWorker' in navigator)) {
      return
    }
    setState('loading')
    setError(null)
    setTestState('idle')
    setTestMessage(null)
    try {
      const reg = await swReady()
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        const endpoint = sub.endpoint
        await sub.unsubscribe()
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        })
      }
      setState('unsubscribed')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo desactivar.')
      setState('unsubscribed')
    }
  }, [])

  /**
   * Recorre el camino real (POST autenticado → `web-push` → teléfono) en vez
   * de simular. Es la única forma de confirmar que quedó andando sin esperar
   * a que ocurra un evento real en la app.
   */
  const sendTest = useCallback(async () => {
    setTestState('sending')
    setTestMessage(null)
    try {
      const res = await fetch('/api/push/test', { method: 'POST' })
      const json = (await res.json().catch(() => ({}))) as {
        error?: string
        sent?: number
        failed?: number
      }
      if (!res.ok) {
        setTestMessage(
          res.status === 404
            ? 'El navegador dice que están activadas, pero el servidor no tiene ninguna suscripción guardada para tu usuario. Desactivá y volvé a activarlas.'
            : (json.error ?? `No se pudo enviar (${res.status}).`),
        )
        setTestState('error')
        return
      }
      const sent = json.sent ?? 0
      setTestMessage(
        sent > 0
          ? `Enviada a ${sent} dispositivo${sent === 1 ? '' : 's'}. Si no te llegó en unos segundos, revisá que las notificaciones del navegador estén permitidas en el sistema operativo.`
          : 'El servidor no pudo entregarla a ningún dispositivo.',
      )
      setTestState(sent > 0 ? 'sent' : 'error')
    } catch {
      setTestMessage('No se pudo conectar con el servidor.')
      setTestState('error')
    }
  }, [])

  return {
    state,
    error,
    subscribe,
    unsubscribe,
    sendTest,
    testState,
    testMessage,
  }
}
