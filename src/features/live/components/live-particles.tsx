'use client'

// Partículas de fondo sutiles para el Modo Live. Presentacional y solo-CSS
// (deriva/twinkle via @keyframes en globals.css). pointer-events:none → no
// bloquea clics. Cada dot varía posición/tamaño/tempo para no verse mecánico.
//
// 'use client' porque lee `showParticles` del store persistido para poder
// apagarse desde el switch "Brillos de fondo" del modal de configuración sin
// que `app/(dashboard)/layout.tsx` (Server Component) tenga que saberlo.

import { useSyncExternalStore } from 'react'
import { useLiveCameraStore } from '@/lib/layout/live-camera-store'

const PARTICLES = [
  { left: '8%', top: '18%', size: 6, delay: 0, duration: 9 },
  { left: '22%', top: '72%', size: 4, delay: 1.5, duration: 11 },
  { left: '35%', top: '30%', size: 8, delay: 3, duration: 8 },
  { left: '48%', top: '84%', size: 5, delay: 0.8, duration: 12 },
  { left: '60%', top: '22%', size: 7, delay: 2.2, duration: 10 },
  { left: '72%', top: '60%', size: 4, delay: 4, duration: 9 },
  { left: '84%', top: '35%', size: 6, delay: 1.2, duration: 13 },
  { left: '92%', top: '78%', size: 5, delay: 3.6, duration: 8 },
  { left: '15%', top: '48%', size: 5, delay: 2.8, duration: 11 },
  { left: '40%', top: '58%', size: 4, delay: 5, duration: 10 },
  { left: '66%', top: '88%', size: 6, delay: 0.4, duration: 12 },
  { left: '78%', top: '12%', size: 5, delay: 4.4, duration: 9 },
  { left: '28%', top: '10%', size: 4, delay: 6, duration: 13 },
  { left: '54%', top: '44%', size: 7, delay: 1.9, duration: 11 },
]

export function LiveParticles() {
  // Gate client-only: evita leer el store persistido (hidratado desde
  // localStorage) antes de que el cliente haya montado, mismo patrón que
  // `live-camera-overlay.tsx`.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
  const showParticles = useLiveCameraStore((s) => s.showParticles)

  if (!mounted || !showParticles) {
    return null
  }

  return (
    <div className="live-particles" aria-hidden>
      {PARTICLES.map((p, i) => (
        <span
          key={i}
          className="live-particle"
          style={{
            left: p.left,
            top: p.top,
            width: p.size,
            height: p.size,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
          }}
        />
      ))}
    </div>
  )
}
