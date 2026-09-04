'use client'

// Tarjeta "Ruta de importación": loop de 18s con 4 escenas encadenadas
// (subasta ganada → cruzando el mar → aduana → entregado). Ventana flotante
// arrastrable/redimensionable/minimizable — hermana de `LiveCameraOverlay`,
// mismo mecanismo (`usePointerGesture`/`useDragPosition`) y mismo `partialize`
// de `live-camera-store.ts` para posición/escala/minimizado. La ilustración
// (`.live-route-scenes` para abajo) sigue siendo puramente decorativa,
// `pointer-events: none` heredado de `.live-route-animation` — solo el header
// (drag) y la manija (resize) reciben punteros, con `pointer-events: auto`
// puntual en `globals.css`.
//
// 'use client' porque lee el store persistido — mismo gate `mounted` que
// `live-particles.tsx`/`live-frame.tsx` para no leer localStorage antes de
// hidratar.
//
// Colores literales a propósito: es una ilustración sobre fondo oscuro fijo,
// no adopta el tema — se ve igual en claro/oscuro (excepción explícita a la
// regla de tokens). El chrome nuevo (header/manija/pastilla) también usa
// colores literales para no desentonar con esa paleta fija.

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Maximize2, Minus } from 'lucide-react'
import {
  useLiveCameraStore,
  MIN_ROUTE_SCALE,
  MAX_ROUTE_SCALE,
} from '@/lib/layout/live-camera-store'
import { usePointerGesture, useDragPosition } from '@/hooks/use-pointer-gesture'

export const ROUTE_CARD_WIDTH = 258
export const ROUTE_CARD_HEIGHT = 150
// Separación del borde del viewport para la posición default (primer mount,
// sin posición persistida todavía) — no el `bottom:56px` del mockup, que
// despejaba el chrome de su propia demo; acá no hay nada que despejar en esa
// esquina, así que un margen simétrico normal alcanza.
export const ROUTE_CARD_MARGIN = 20

// Cuántos px de arrastre horizontal de la manija recorren todo el rango de
// escala (MIN_ROUTE_SCALE a MAX_ROUTE_SCALE) — arbitrario, calibrado para que
// el gesto se sienta parecido al resize de 300px (220-520) de la cámara.
const SCALE_DRAG_RANGE = 220

function getDefaultRoutePosition(scale: number) {
  if (typeof window === 'undefined') {
    return { x: ROUTE_CARD_MARGIN, y: ROUTE_CARD_MARGIN }
  }
  return {
    x: Math.max(
      0,
      window.innerWidth - ROUTE_CARD_WIDTH * scale - ROUTE_CARD_MARGIN,
    ),
    y: Math.max(
      0,
      window.innerHeight - ROUTE_CARD_HEIGHT * scale - ROUTE_CARD_MARGIN,
    ),
  }
}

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
  const {
    showRouteAnimation,
    routePosition,
    routeScale,
    routeMinimized,
    setRoutePosition,
    setRouteScale,
    setRouteMinimized,
  } = useLiveCameraStore()
  const boxRef = useRef<HTMLDivElement>(null)

  const position = routePosition ?? getDefaultRoutePosition(routeScale)

  // Reencaja la tarjeta dentro del viewport al montar y al achicar el
  // navegador — mismo patrón que `LiveCameraOverlay`, adaptado para que el
  // clamp use el tamaño *visual* (`offsetWidth/Height * scale`), no el de
  // layout: un `transform: scale` no cambia `offsetWidth`/`offsetHeight`.
  // También es lo que resuelve la posición default (`routePosition: null`)
  // en un valor concreto la primera vez que hay `window` disponible.
  useEffect(() => {
    if (!mounted) {
      return
    }
    function clamp() {
      const el = boxRef.current
      if (!el) {
        return
      }
      const state = useLiveCameraStore.getState()
      const scale = state.routeMinimized ? 1 : state.routeScale
      const pos =
        state.routePosition ?? getDefaultRoutePosition(state.routeScale)
      const w = el.offsetWidth * scale
      const h = el.offsetHeight * scale
      const maxX = Math.max(0, window.innerWidth - w)
      const maxY = Math.max(0, window.innerHeight - h)
      const nx = Math.min(Math.max(0, pos.x), maxX)
      const ny = Math.min(Math.max(0, pos.y), maxY)
      if (state.routePosition == null || nx !== pos.x || ny !== pos.y) {
        setRoutePosition({ x: nx, y: ny })
      }
    }
    clamp()
    window.addEventListener('resize', clamp)
    return () => window.removeEventListener('resize', clamp)
  }, [mounted, routeMinimized, setRoutePosition])

  // ── Arrastre (header y pastilla) ─────────────────────────────────────────
  // Hooks antes del `if (!mounted) return null` de abajo: son hooks de React
  // de verdad, no pueden llamarse condicionalmente. Un solo handler para las
  // dos ramas: es la misma ventana, una sola `position` en el store. El
  // `scale` condicional es la parte que sí hay que resolver a mano (a
  // diferencia de la cámara, donde el tamaño real cambia igual en las dos
  // ramas): la pastilla no lleva `transform: scale` — solo la ventana
  // expandida —, así que su clamp tiene que usar factor 1 sobre el tamaño de
  // layout real de la pastilla, no `routeScale`. `boxRef` ya apunta al nodo
  // que esté montado (pastilla o tarjeta), así que el resto del clamp no
  // necesita distinguir el caso.
  const onDragPointerDown = useDragPosition({
    position,
    setPosition: setRoutePosition,
    boxRef,
    scale: routeMinimized ? 1 : routeScale,
  })

  // ── Redimensionar (manija, escala la tarjeta entera) ────────────────────────
  // A diferencia de la cámara (que cambia `width` real), acá agrandar/achicar
  // es un `transform: scale` sobre el mismo layout en píxeles absolutos — la
  // escena nunca se remonta ni recalcula, así que sus animaciones CSS siguen
  // corriendo sin salto. `transform-origin: top left` hace que crecer empuje
  // el borde derecho/inferior hacia afuera mientras `left/top` (la esquina
  // arrastrada) queda fija; si eso saca la tarjeta del viewport, `nx`/`ny`
  // reubican esa esquina para que el tamaño visual nuevo siga entrando.
  const onResizePointerDown = usePointerGesture<{
    startX: number
    startScale: number
    scale: number
    x: number
    y: number
  }>({
    onStart: (e) => {
      // La manija es hermana del header, no anidada — defensivo, para que su
      // pointerdown nunca dispare también el drag del header.
      e.stopPropagation()
      return {
        startX: e.clientX,
        startScale: routeScale,
        scale: routeScale,
        x: position.x,
        y: position.y,
      }
    },
    onMove: (e, s) => {
      const newScale = Math.min(
        MAX_ROUTE_SCALE,
        Math.max(
          MIN_ROUTE_SCALE,
          s.startScale + (e.clientX - s.startX) / SCALE_DRAG_RANGE,
        ),
      )
      const el = boxRef.current
      const w = (el?.offsetWidth ?? ROUTE_CARD_WIDTH) * newScale
      const h = (el?.offsetHeight ?? ROUTE_CARD_HEIGHT) * newScale
      const maxX = Math.max(0, window.innerWidth - w)
      const maxY = Math.max(0, window.innerHeight - h)
      const nx = Math.min(Math.max(0, s.x), maxX)
      const ny = Math.min(Math.max(0, s.y), maxY)
      if (el) {
        el.style.transform = `scale(${newScale})`
        el.style.left = `${nx}px`
        el.style.top = `${ny}px`
      }
      return { ...s, scale: newScale, x: nx, y: ny }
    },
    onEnd: (s) => {
      setRouteScale(s.scale)
      setRoutePosition({ x: s.x, y: s.y })
    },
  })

  if (!mounted || !showRouteAnimation) {
    return null
  }

  // ── Pastilla minimizada ──────────────────────────────────────────────────
  // Mismo idioma visual que la de `LiveCameraOverlay` (pastilla redonda,
  // punto + etiqueta + botón restaurar) — dos ventanas flotantes hermanas no
  // pueden minimizarse distinto. Tampoco al arrastrarse: mismo
  // `onDragPointerDown` que el header de la tarjeta expandida, misma
  // `position` persistida. El botón restaurar corta la propagación en su
  // propio `pointerdown` para que arrastrar desde ahí no dispare un gesto —
  // un click simple lo sigue restaurando. Se apila con la pastilla de
  // `LiveCameraOverlay` si terminan en el mismo lugar — sin avoidance
  // automático, mismo criterio que las dos ventanas expandidas (ver
  // `live-camera-overlay.tsx`).
  if (routeMinimized) {
    return (
      <div
        ref={boxRef}
        onPointerDown={onDragPointerDown}
        style={{ left: position.x, top: position.y }}
        className="fixed z-45 flex cursor-grab touch-none items-center gap-2.5 rounded-full border border-(--color-line-strong) bg-(--color-surface) py-1.5 pr-1.5 pl-3 shadow-2xl active:cursor-grabbing"
      >
        <span
          aria-hidden
          className="live-route-pill-dot h-2 w-2 shrink-0 animate-pulse rounded-full"
        />
        <span className="text-sm font-medium text-foreground">
          Ruta de importación
        </span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setRouteMinimized(false)}
          aria-label="Restaurar ruta de importación"
          className="live-route-pill-restore-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors"
        >
          <Maximize2 size={14} />
        </button>
      </div>
    )
  }

  return (
    <div
      ref={boxRef}
      style={{
        left: position.x,
        top: position.y,
        transform: `scale(${routeScale})`,
        transformOrigin: 'top left',
      }}
      className="live-route-animation"
    >
      <div onPointerDown={onDragPointerDown} className="live-route-header">
        <span aria-hidden className="live-route-dot" />
        <span className="live-route-title">Ruta de importación</span>
        <button
          type="button"
          onClick={() => setRouteMinimized(true)}
          aria-label="Minimizar ruta de importación"
          className="live-route-minimize-btn transition-colors"
        >
          <Minus size={11} />
        </button>
      </div>
      <div className="live-route-scenes" aria-hidden>
        <SceneAuctionWon />
        <SceneShip />
        <SceneCustoms />
        <SceneDelivered />
      </div>
      <div
        onPointerDown={onResizePointerDown}
        aria-label="Redimensionar ruta de importación"
        className="live-route-resize-handle"
      >
        <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M11 3L3 11M11 7l-4 4"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  )
}
