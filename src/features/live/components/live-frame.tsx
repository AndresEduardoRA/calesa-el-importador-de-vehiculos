'use client'

// Marco decorativo del Modo Live: borde+glow del viewport, 4 brackets de
// esquina, 4 barridos de borde y el badge "EN VIVO" con cronómetro. Todo
// pointer-events:none (heredado de .live-frame en globals.css) — es
// decorativo, no puede interceptar un solo clic.
//
// 'use client' por el cronómetro (Date.now()) y porque lee `streamStartedAt`
// del store persistido — mismo gate `mounted` que `live-particles.tsx` para
// no leer localStorage antes de hidratar.

import { useEffect, useSyncExternalStore } from 'react'
import { useLiveCameraStore } from '@/lib/layout/live-camera-store'

const CORNERS = [
  {
    key: 'tl',
    style: { top: 0, left: 0 },
    delay: 0,
    color: 'copper' as const,
    path: 'M3 52V17A14 14 0 0 1 17 3h35',
  },
  {
    key: 'tr',
    style: { top: 0, right: 0 },
    delay: 0.9,
    color: 'copper' as const,
    path: 'M63 52V17A14 14 0 0 0 49 3H14',
  },
  {
    key: 'bl',
    style: { bottom: 0, left: 0 },
    delay: 1.8,
    color: 'brand' as const,
    path: 'M3 14v35a14 14 0 0 0 14 14h35',
  },
  {
    key: 'br',
    style: { bottom: 0, right: 0 },
    delay: 2.7,
    color: 'brand' as const,
    path: 'M63 14v35a14 14 0 0 1-14 14H14',
  },
]

const STROKE = {
  copper: 'var(--color-copper)',
  brand: 'var(--color-brand-400)',
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(h)}:${pad(m)}:${pad(s)}`
}

// Aislado en su propio hook/componente para que el segundero no
// re-renderice el borde/brackets/barridos — mismo criterio que la línea de
// "ahora" de `week-view.tsx` aísla su propio tick.
function useElapsedLabel(startedAt: number | null): string | null {
  return useSyncExternalStore(
    (onStoreChange) => {
      const id = setInterval(onStoreChange, 1000)
      return () => clearInterval(id)
    },
    () =>
      startedAt == null
        ? null
        : formatElapsed(Math.max(0, Date.now() - startedAt)),
    () => null,
  )
}

function LiveBadgeTimer({ startedAt }: { startedAt: number | null }) {
  const label = useElapsedLabel(startedAt)
  return (
    <span className="live-badge-timer font-mono">{label ?? '00:00:00'}</span>
  )
}

export function LiveFrame() {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
  const streamStartedAt = useLiveCameraStore((s) => s.streamStartedAt)
  const setStreamStartedAt = useLiveCameraStore((s) => s.setStreamStartedAt)

  // Red de seguridad de migración: una sesión que ya estaba en Modo Live
  // antes de este cambio no pasó por `live-toggle.tsx` (el camino normal
  // que arranca el cronómetro), así que `streamStartedAt` puede seguir
  // `null` acá. Se inicializa una sola vez para no mostrar un cronómetro
  // roto — no reemplaza al camino normal, solo cubre el caso borde.
  useEffect(() => {
    if (mounted && streamStartedAt == null) {
      setStreamStartedAt(Date.now())
    }
  }, [mounted, streamStartedAt, setStreamStartedAt])

  if (!mounted) {
    return null
  }

  return (
    <div className="live-frame" aria-hidden>
      <div className="live-frame-border" />

      {/* Barridos de borde: arriba/abajo (X), izquierda/derecha (Y). */}
      <div
        className="live-sweep-track"
        style={{ top: 0, left: 0, right: 0, height: 2 }}
      >
        <div
          className="live-sweep-bar-a live-sweep-x"
          style={{ animationDuration: '7s', animationDelay: '0s' }}
        />
      </div>
      <div
        className="live-sweep-track"
        style={{ bottom: 0, left: 0, right: 0, height: 2 }}
      >
        <div
          className="live-sweep-bar-b live-sweep-x"
          style={{ animationDuration: '9s', animationDelay: '2.5s' }}
        />
      </div>
      <div
        className="live-sweep-track"
        style={{ top: 0, bottom: 0, left: 0, width: 2 }}
      >
        <div
          className="live-sweep-bar-a live-sweep-y"
          style={{ animationDuration: '11s', animationDelay: '1.2s' }}
        />
      </div>
      <div
        className="live-sweep-track"
        style={{ top: 0, bottom: 0, right: 0, width: 2 }}
      >
        <div
          className="live-sweep-bar-b live-sweep-y"
          style={{ animationDuration: '13s', animationDelay: '4s' }}
        />
      </div>

      {/* Brackets de esquina. */}
      {CORNERS.map((c) => (
        <svg
          key={c.key}
          width={66}
          height={66}
          viewBox="0 0 66 66"
          className="live-bracket"
          style={{ ...c.style, animationDelay: `${c.delay}s` }}
        >
          <path
            d={c.path}
            fill="none"
            stroke={STROKE[c.color]}
            strokeWidth={3.2}
            strokeLinecap="round"
          />
        </svg>
      ))}

      {/* Badge "EN VIVO". */}
      <div className="live-badge">
        <span className="live-badge-dot" />
        EN VIVO
        <span className="live-badge-divider" />
        <LiveBadgeTimer startedAt={streamStartedAt} />
      </div>
    </div>
  )
}
