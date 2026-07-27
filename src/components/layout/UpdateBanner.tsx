'use client'
import { useEffect, useRef, useState } from 'react'

const ENABLE_SW = process.env.NEXT_PUBLIC_ENABLE_SW === 'true'
const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? ''
const STORAGE_KEY = 'crm_build_id'
const POLL_MS = 5 * 60 * 1000

export default function UpdateBanner() {
  const [show, setShow] = useState(false)
  const regRef = useRef<ServiceWorkerRegistration | null>(null)

  useEffect(() => {
    if (!ENABLE_SW || !('serviceWorker' in navigator)) {
      return
    }

    // Always write current build ID so the "just reloaded after update" case is silent.
    if (BUILD_ID) {
      localStorage.setItem(STORAGE_KEY, BUILD_ID)
    }

    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        regRef.current = reg

        if (reg.waiting && navigator.serviceWorker.controller) {
          setShow(true)
        }

        reg.addEventListener('updatefound', () => {
          const next = reg.installing
          if (!next) {
            return
          }

          next.addEventListener('statechange', () => {
            if (
              next.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              setShow(true)
            }
          })
        })

        reg.update().catch(() => {})
      })
      .catch(() => {})

    const iv = setInterval(async () => {
      try {
        const res = await fetch('/api/build-id', { cache: 'no-store' })

        if (!res.ok) {
          return
        }

        const { buildId } = (await res.json()) as {
          buildId: string
        }

        const stored = localStorage.getItem(STORAGE_KEY)

        if (stored && buildId && stored !== buildId) {
          setShow(true)
        }
      } catch {}
    }, POLL_MS)

    return () => clearInterval(iv)
  }, [])

  async function handleUpdate() {
    const reg = regRef.current
    if (reg?.waiting) {
      // Let the new SW take over; reload once it does.
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => window.location.reload(),
        { once: true },
      )
      reg.waiting.postMessage({ type: 'SKIP_WAITING' })
    } else {
      // Trigger SW update check then hard-reload.
      try {
        await reg?.update()
      } catch {}
      window.location.reload()
    }
  }

  if (!show) {
    return null
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border px-4 py-3 shadow-lg"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-line-strong)',
        color: 'var(--color-ink)',
      }}
    >
      <span className="whitespace-nowrap text-sm font-medium">
        Actualización disponible
      </span>
      <button onClick={handleUpdate} className="btn btn-copper btn-sm">
        Actualizar
      </button>
    </div>
  )
}
