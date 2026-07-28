'use client'

import { useEffect, useState, useCallback } from 'react'

type PushState =
  'unsupported' | 'denied' | 'unsubscribed' | 'subscribed' | 'loading'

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
  'No hay service worker registrado (revisa NEXT_PUBLIC_ENABLE_SW en el hosting).'

export function usePushSubscription() {
  const [state, setState] = useState<PushState>('loading')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Detección de soporte del navegador al montar: no hay prop de la que
    // derivar este estado (SSR no tiene navigator/Notification/PushManager).
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState('unsupported')
      return
    }
    if (Notification.permission === 'denied') {
      setState('denied')
      return
    }
    swReady().then((reg) => {
      if (!reg) {
        setState('unsupported')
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
      setError(e instanceof Error ? e.message : 'No se pudo activar el push.')
      setState('unsubscribed')
    }
  }, [])

  const unsubscribe = useCallback(async () => {
    if (!('serviceWorker' in navigator)) {
      return
    }
    setState('loading')
    setError(null)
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

  return { state, error, subscribe, unsubscribe }
}
