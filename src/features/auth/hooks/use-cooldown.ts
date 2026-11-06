'use client'

import { useCallback, useEffect, useState } from 'react'
import { secondsLeft } from '@/features/auth/lib/recovery'

/**
 * Una cuenta atrás que sobrevive a recargar la página: guarda en `sessionStorage` hasta cuándo se espera, por `key`.
 * `sessionStorage` puede faltar o lanzar (ventana privada, datos bloqueados): sin él la pantalla anda igual, sólo que la espera
 * no sobrevive a un F5.
 *
 * Sólo cuenta lo que ESTA pestaña pidió: no sabe nada del servidor, así que no revela qué cuentas existen.
 */
function readUntil(key: string): number {
  try {
    const value = Number(window.sessionStorage.getItem(key))
    return Number.isFinite(value) ? value : 0
  } catch {
    return 0
  }
}

function writeUntil(key: string, until: number): void {
  try {
    window.sessionStorage.setItem(key, String(until))
  } catch {
    // sin almacenamiento: la cuenta atrás sigue en memoria
  }
}

export function useCooldown(key: string): {
  /** Segundos que faltan (0 = se puede pedir). */
  left: number
  /** Arranca la espera. */
  start: (seconds: number) => void
} {
  const [state, setState] = useState<{ key: string; until: number } | null>(
    null,
  )
  const [now, setNow] = useState(0)

  // Lo guardado para esta clave se lee ya montado (en el servidor no hay `window`): al principio no hay espera.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- leer el almacenamiento del navegador es el motivo del efecto
    setState({ key, until: readUntil(key) })
    setNow(Date.now())
  }, [key])

  const until = state?.key === key ? state.until : 0

  useEffect(() => {
    if (until <= Date.now()) {
      return
    }
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [until])

  const start = useCallback(
    (seconds: number) => {
      const next = Date.now() + seconds * 1000
      writeUntil(key, next)
      setState({ key, until: next })
      setNow(Date.now())
    },
    [key],
  )

  return { left: secondsLeft(until, now), start }
}
