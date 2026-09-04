'use client'

// Tarjeta "Ruta de importación": loop de 18s con 4 escenas encadenadas
// (subasta ganada → cruzando el mar → aduana → entregado), abajo a la
// derecha. Decorativa, pointer-events:none (heredado de .live-route-animation
// en globals.css) — no puede interceptar un clic de la app que está debajo.
//
// 'use client' porque lee `showRouteAnimation` del store persistido — mismo
// gate `mounted` que `live-particles.tsx`/`live-frame.tsx` para no leer
// localStorage antes de hidratar.
//
// Colores literales a propósito: es una ilustración sobre fondo oscuro fijo,
// no adopta el tema — se ve igual en claro/oscuro (excepción explícita a la
// regla de tokens; el chrome de la tarjeta usaría tokens, la escena no).

import { useSyncExternalStore } from 'react'
import { useLiveCameraStore } from '@/lib/layout/live-camera-store'

export const ROUTE_CARD_WIDTH = 258
export const ROUTE_CARD_HEIGHT = 150
// Separación del borde del viewport (right/bottom) — no el `bottom:56px` del
// mockup, que despejaba el chrome de su propia demo; acá no hay nada que
// despejar en esa esquina, así que un margen simétrico normal alcanza.
export const ROUTE_CARD_MARGIN = 20

const CONFETTI = [
  { left: '16%', color: '#465fff', dur: 2.4, delay: 0 },
  { left: '28%', color: '#f79009', dur: 2.9, delay: 0.4 },
  { left: '40%', color: '#12b76a', dur: 2.6, delay: 0.9 },
  { left: '52%', color: '#7592ff', dur: 3.1, delay: 0.2 },
  { left: '64%', color: '#f04438', dur: 2.5, delay: 1.1 },
  { left: '76%', color: '#465fff', dur: 2.8, delay: 0.6 },
  { left: '86%', color: '#f79009', dur: 3, delay: 1.5 },
  { left: '22%', color: '#12b76a', dur: 2.7, delay: 1.8 },
  { left: '70%', color: '#7592ff', dur: 2.4, delay: 2.1 },
]

function SceneAuctionWon() {
  return (
    <div className="live-route-scene" style={{ animationDelay: '0s' }}>
      <div
        style={{
          position: 'absolute',
          top: 9,
          left: 12,
          fontSize: 10,
          fontWeight: 600,
          color: '#9cb9ff',
          letterSpacing: '.04em',
        }}
      >
        01 · Subasta ganada
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          left: 0,
          right: 0,
          height: 1,
          background: 'rgba(156,185,255,.25)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 17,
          left: 82,
          width: 96,
          height: 11,
          borderRadius: 3,
          background: 'rgba(117,146,255,.22)',
        }}
      />
      <div
        className="live-route-hop"
        style={{
          position: 'absolute',
          bottom: 28,
          left: 96,
          animationDuration: '2.2s',
        }}
      >
        <div style={{ position: 'relative', width: 66, height: 34 }}>
          <div
            style={{
              position: 'absolute',
              left: 0,
              bottom: 6,
              width: 66,
              height: 17,
              borderRadius: '8px 11px 5px 5px',
              background: '#465fff',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 13,
              bottom: 20,
              width: 31,
              height: 14,
              borderRadius: '9px 9px 2px 2px',
              background: '#7592ff',
            }}
          />
          <div
            className="live-route-blink"
            style={{
              position: 'absolute',
              left: 17,
              bottom: 23,
              width: 9,
              height: 8,
              borderRadius: '50%',
              background: '#fff',
              animationDuration: '4s',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 19,
              bottom: 25,
              width: 4,
              height: 4,
              borderRadius: '50%',
              background: '#101828',
            }}
          />
          <div
            className="live-route-blink"
            style={{
              position: 'absolute',
              left: 30,
              bottom: 23,
              width: 9,
              height: 8,
              borderRadius: '50%',
              background: '#fff',
              animationDuration: '4s',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 32,
              bottom: 25,
              width: 4,
              height: 4,
              borderRadius: '50%',
              background: '#101828',
            }}
          />
          <div
            style={{
              position: 'absolute',
              right: 3,
              bottom: 13,
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: '#f79009',
            }}
          />
          <div
            className="live-route-wheel"
            style={{
              position: 'absolute',
              left: 9,
              bottom: 0,
              width: 15,
              height: 15,
              borderRadius: '50%',
              background: '#101828',
              border: '2px solid #344054',
              animationDuration: '1.1s',
            }}
          />
          <div
            className="live-route-wheel"
            style={{
              position: 'absolute',
              right: 9,
              bottom: 0,
              width: 15,
              height: 15,
              borderRadius: '50%',
              background: '#101828',
              border: '2px solid #344054',
              animationDuration: '1.1s',
            }}
          />
        </div>
      </div>
      <div
        className="live-route-gavel"
        style={{
          position: 'absolute',
          top: 30,
          right: 34,
          width: 38,
          height: 8,
          borderRadius: 3,
          background: '#d0d5dd',
          transformOrigin: 'right center',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 24,
          right: 26,
          width: 14,
          height: 20,
          borderRadius: 4,
          background: '#98a2b3',
        }}
      />
    </div>
  )
}

function SceneShip() {
  return (
    <div className="live-route-scene" style={{ animationDelay: '4.5s' }}>
      <div
        style={{
          position: 'absolute',
          top: 9,
          left: 12,
          fontSize: 10,
          fontWeight: 600,
          color: '#9cb9ff',
          letterSpacing: '.04em',
        }}
      >
        02 · Cruzando el mar
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 30,
          background: 'rgba(70,95,255,.14)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 22,
          left: 0,
          right: 0,
          height: 2,
          background: 'rgba(156,185,255,.3)',
          borderRadius: 2,
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 12,
          left: 0,
          right: 0,
          height: 2,
          background: 'rgba(156,185,255,.18)',
          borderRadius: 2,
        }}
      />
      <div
        className="live-route-sail"
        style={{ position: 'absolute', bottom: 24, left: 0 }}
      >
        <div className="live-route-bob">
          <div style={{ position: 'relative', width: 104, height: 52 }}>
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                width: 104,
                height: 20,
                borderRadius: '3px 3px 12px 12px',
                background: '#1d2939',
                borderTop: '2px solid #344054',
              }}
            />
            <div
              style={{
                position: 'absolute',
                bottom: 20,
                left: 8,
                width: 20,
                height: 12,
                borderRadius: 2,
                background: '#465fff',
              }}
            />
            <div
              style={{
                position: 'absolute',
                bottom: 20,
                left: 30,
                width: 20,
                height: 12,
                borderRadius: 2,
                background: '#f79009',
              }}
            />
            <div
              style={{
                position: 'absolute',
                bottom: 32,
                left: 14,
                width: 20,
                height: 12,
                borderRadius: 2,
                background: '#7592ff',
              }}
            />
            <div
              style={{
                position: 'absolute',
                bottom: 20,
                right: 4,
                width: 26,
                height: 22,
                borderRadius: '3px 3px 0 0',
                background: '#344054',
              }}
            />
            <div
              style={{
                position: 'absolute',
                bottom: 30,
                right: 9,
                width: 16,
                height: 6,
                borderRadius: 2,
                background: '#9cb9ff',
              }}
            />
            <div
              style={{
                position: 'absolute',
                bottom: 44,
                left: 22,
                width: 36,
                height: 9,
                borderRadius: 5,
                background: '#465fff',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

function SceneCustoms() {
  return (
    <div className="live-route-scene" style={{ animationDelay: '9s' }}>
      <div
        style={{
          position: 'absolute',
          top: 9,
          left: 12,
          fontSize: 10,
          fontWeight: 600,
          color: '#9cb9ff',
          letterSpacing: '.04em',
        }}
      >
        03 · Aduana
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          left: 0,
          right: 0,
          height: 1,
          background: 'rgba(156,185,255,.25)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 17,
          left: 0,
          right: 0,
          height: 2,
          overflow: 'hidden',
        }}
      >
        <div className="live-route-road" style={{ display: 'flex', gap: 10 }}>
          {Array.from({ length: 14 }).map((_, i) => (
            <span
              key={i}
              style={{
                width: 12,
                height: 2,
                flex: 'none',
                background: 'rgba(156,185,255,.35)',
              }}
            />
          ))}
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 17,
          left: 74,
          width: 8,
          height: 64,
          borderRadius: 2,
          background: '#344054',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 17,
          right: 60,
          width: 8,
          height: 64,
          borderRadius: 2,
          background: '#344054',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 14,
          left: 74,
          right: 60,
          height: 16,
          borderRadius: 3,
          background: '#1d2939',
          border: '1px solid rgba(156,185,255,.2)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 18,
          left: 0,
          right: 0,
          textAlign: 'center',
          fontSize: 8.5,
          fontWeight: 700,
          letterSpacing: '.14em',
          color: '#9cb9ff',
        }}
      >
        ADUANA
      </div>
      <div
        className="live-route-cross"
        style={{ position: 'absolute', bottom: 24, left: 0 }}
      >
        <div style={{ position: 'relative', width: 56, height: 28 }}>
          <div
            style={{
              position: 'absolute',
              left: 0,
              bottom: 5,
              width: 56,
              height: 14,
              borderRadius: '7px 9px 4px 4px',
              background: '#465fff',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 11,
              bottom: 16,
              width: 26,
              height: 12,
              borderRadius: '7px 7px 2px 2px',
              background: '#7592ff',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 15,
              bottom: 19,
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#fff',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 25,
              bottom: 19,
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#fff',
            }}
          />
          <div
            className="live-route-wheel"
            style={{
              position: 'absolute',
              left: 7,
              bottom: 0,
              width: 12,
              height: 12,
              borderRadius: '50%',
              background: '#101828',
              border: '2px solid #344054',
              animationDuration: '1s',
            }}
          />
          <div
            className="live-route-wheel"
            style={{
              position: 'absolute',
              right: 7,
              bottom: 0,
              width: 12,
              height: 12,
              borderRadius: '50%',
              background: '#101828',
              border: '2px solid #344054',
              animationDuration: '1s',
            }}
          />
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          top: 44,
          right: 12,
          width: 40,
          height: 26,
          borderRadius: 3,
          background: '#f9fafb',
        }}
      />
      <div
        className="live-route-stamp"
        style={{
          position: 'absolute',
          top: 44,
          right: 12,
          width: 40,
          height: 26,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span
          style={{
            width: 22,
            height: 22,
            borderRadius: '50%',
            border: '2.5px solid #027a48',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg width={11} height={11} viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="M2 6.4l2.6 2.6L10 3.4"
              fill="none"
              stroke="#027a48"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </div>
    </div>
  )
}

function SceneDelivered() {
  return (
    <div className="live-route-scene" style={{ animationDelay: '13.5s' }}>
      <div
        style={{
          position: 'absolute',
          top: 9,
          left: 12,
          fontSize: 10,
          fontWeight: 600,
          color: '#9cb9ff',
          letterSpacing: '.04em',
        }}
      >
        04 · Entregado
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          left: 0,
          right: 0,
          height: 1,
          background: 'rgba(156,185,255,.25)',
        }}
      />
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          className="live-route-confetti"
          style={{
            position: 'absolute',
            top: 26,
            width: 5,
            height: 5,
            borderRadius: 1,
            left: c.left,
            background: c.color,
            animationDuration: `${c.dur}s`,
            animationDelay: `${c.delay}s`,
          }}
        />
      ))}
      <div
        className="live-route-hop"
        style={{
          position: 'absolute',
          bottom: 28,
          left: 88,
          animationDuration: '1.4s',
        }}
      >
        <div style={{ position: 'relative', width: 70, height: 36 }}>
          <div
            style={{
              position: 'absolute',
              left: 0,
              bottom: 6,
              width: 70,
              height: 18,
              borderRadius: '8px 12px 5px 5px',
              background: '#465fff',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 14,
              bottom: 21,
              width: 33,
              height: 15,
              borderRadius: '9px 9px 2px 2px',
              background: '#7592ff',
            }}
          />
          <div
            className="live-route-blink"
            style={{
              position: 'absolute',
              left: 18,
              bottom: 24,
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: '#fff',
              animationDuration: '3s',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 20,
              bottom: 26,
              width: 4,
              height: 4,
              borderRadius: '50%',
              background: '#101828',
            }}
          />
          <div
            className="live-route-blink"
            style={{
              position: 'absolute',
              left: 32,
              bottom: 24,
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: '#fff',
              animationDuration: '3s',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 34,
              bottom: 26,
              width: 4,
              height: 4,
              borderRadius: '50%',
              background: '#101828',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 10,
              bottom: 0,
              width: 16,
              height: 16,
              borderRadius: '50%',
              background: '#101828',
              border: '2px solid #344054',
            }}
          />
          <div
            style={{
              position: 'absolute',
              right: 10,
              bottom: 0,
              width: 16,
              height: 16,
              borderRadius: '50%',
              background: '#101828',
              border: '2px solid #344054',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: -9,
              left: 26,
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: '#f04438',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: -9,
              left: 35,
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: '#f04438',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: -4,
              left: 33,
              width: 5,
              height: 8,
              borderRadius: 1,
              background: '#d92d20',
            }}
          />
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 2,
          left: 0,
          right: 0,
          textAlign: 'center',
          fontSize: 10,
          fontWeight: 600,
          color: '#12b76a',
        }}
      >
        Unidad entregada al cliente
      </div>
    </div>
  )
}

export function LiveRouteAnimation() {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
  const showRouteAnimation = useLiveCameraStore((s) => s.showRouteAnimation)

  if (!mounted || !showRouteAnimation) {
    return null
  }

  return (
    <div className="live-route-animation" aria-hidden>
      <div className="live-route-header">
        <span className="live-route-dot" />
        <span className="live-route-title">Ruta de importación</span>
      </div>
      <div className="live-route-scenes">
        <SceneAuctionWon />
        <SceneShip />
        <SceneCustoms />
        <SceneDelivered />
      </div>
    </div>
  )
}
