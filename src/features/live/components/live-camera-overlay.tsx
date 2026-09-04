'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  Maximize2,
  Minus,
  GripHorizontal,
  Loader2,
  Settings,
} from 'lucide-react'
import {
  useLiveCameraStore,
  MIN_WIDTH,
  MAX_WIDTH,
} from '@/lib/layout/live-camera-store'
import { usePointerGesture, useDragPosition } from '@/hooks/use-pointer-gesture'
import {
  LiveMarketing,
  type LiveAdvisor,
} from '@/features/live/components/live-marketing'
import {
  LiveSettingsModal,
  type Corner,
} from '@/features/live/components/live-settings-modal'
import { cn } from '@/lib/utils'

const CORNER_MARGIN = 16
const VIDEO_ASPECT = 9 / 16
const METER_BARS = 12
// Primeras 8 barras en verde, últimas 4 en ámbar — gradiente de VU meter
// clásico. Color fijo por barra, no se toca por frame (ver `tick`).
const METER_BAR_COLOR = Array.from({ length: METER_BARS }, (_, i) =>
  i < 8 ? 'bg-emerald-500' : 'bg-amber-500',
)

export function LiveCameraOverlay({ advisor }: { advisor: LiveAdvisor }) {
  const {
    stream,
    status,
    errorMsg,
    micEnabled,
    position,
    width,
    minimized,
    showMarketing,
    start,
    stop,
    toggleMic,
    refreshDevices,
    setPosition,
    setWidth,
    setMinimized,
  } = useLiveCameraStore()

  const [settingsOpen, setSettingsOpen] = useState(false)

  // Gate client-only (false en server, true en cliente) sin setState-en-efecto:
  // mantiene el `if (!mounted) return null` que evita mismatch SSR y accesos a
  // navigator durante el render del server.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
  const videoRef = useRef<HTMLVideoElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const barsRef = useRef<(HTMLSpanElement | null)[]>([])

  // Enumerar dispositivos y reaccionar a cambios de hardware.
  // Cleanup: al desmontar (salir de live) se corta el stream → sin cámara fantasma.
  useEffect(() => {
    refreshDevices()
    const md = navigator.mediaDevices
    md?.addEventListener?.('devicechange', refreshDevices)
    return () => {
      md?.removeEventListener?.('devicechange', refreshDevices)
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Conecta el MediaStream al elemento <video>. Depende también de
  // `minimized`: la pastilla desmonta el <video>, así que al restaurar hay
  // que reasignar el stream al nodo recién montado (el effect no se dispara
  // solo porque cambió qué rama de JSX está montada).
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream
    }
  }, [stream, minimized])

  // VU meter: AudioContext + AnalyserNode leídos con rAF. Se re-crea con cada
  // stream nuevo (cambio de mic) y se cierra en el cleanup (desmontar/salir de
  // live/apagar) para no dejar AudioContext ni rAF colgados.
  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) {
      return
    }
    const AC =
      typeof window !== 'undefined'
        ? (window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext)
        : undefined
    if (!AC) {
      return
    }

    const ctx = new AC()
    // Algunos navegadores lo crean "suspended"; el gesto de "Encender" ya ocurrió.
    void ctx.resume()
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    analyser.smoothingTimeConstant = 0.6
    source.connect(analyser) // NO conectar a destination (evita eco).

    const data = new Uint8Array(analyser.fftSize)
    let raf = 0
    const GAIN = 1.8

    const tick = () => {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (let i = 0; i < data.length; i++) {
        const v = (data[i]! - 128) / 128
        sum += v * v
      }
      const rms = Math.sqrt(sum / data.length)
      const muted = !useLiveCameraStore.getState().micEnabled
      const level = muted ? 0 : Math.min(1, rms * GAIN)
      // 12 barras: cada una se "llena" progresivamente a medida que `level`
      // supera su umbral (i/12). Escritura directa a DOM vía refs, cero
      // setState por frame — más barras, misma restricción.
      const lit = level * METER_BARS
      barsRef.current.forEach((bar, i) => {
        if (!bar) {
          return
        }
        const fill = Math.min(Math.max(lit - i, 0), 1)
        bar.style.transform = `scaleY(${(0.18 + fill * 0.82).toFixed(3)})`
        bar.style.opacity = fill > 0.05 ? '1' : '0.45'
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      source.disconnect()
      analyser.disconnect()
      void ctx.close()
    }
  }, [stream])

  // Si el navegador se achica (o al montar, para una `position` guardada de
  // una pantalla más grande), reencajar el box dentro del viewport — mide lo
  // que esté realmente montado (ventana o pastilla) vía `boxRef`. Depende de
  // `minimized` para reencajar de inmediato al cambiar de tamaño real entre
  // una rama y otra, no solo en el próximo resize del navegador.
  useEffect(() => {
    if (!mounted) {
      return
    }
    function clamp() {
      const el = boxRef.current
      if (!el) {
        return
      }
      const { x, y } = useLiveCameraStore.getState().position
      const maxX = Math.max(0, window.innerWidth - el.offsetWidth)
      const maxY = Math.max(0, window.innerHeight - el.offsetHeight)
      const nx = Math.min(Math.max(0, x), maxX)
      const ny = Math.min(Math.max(0, y), maxY)
      if (nx !== x || ny !== y) {
        setPosition({ x: nx, y: ny })
      }
    }
    clamp()
    window.addEventListener('resize', clamp)
    return () => window.removeEventListener('resize', clamp)
  }, [mounted, minimized, setPosition])

  // ── Arrastre ───────────────────────────────────────────────────────────────
  // Los hooks van antes del `if (!mounted) return null` de abajo: son hooks
  // de React de verdad (usan `useRef`/`useEffect` por dentro), así que no
  // pueden llamarse condicionalmente.
  // Un solo handler para las dos ramas (header de la ventana expandida y la
  // pastilla minimizada): es la misma ventana, una sola `position` en el
  // store — no hace falta un segundo `useDragPosition`. El clamp usa
  // `boxRef.current` en cada `pointermove`, y `boxRef` apunta al nodo que
  // esté montado en ese momento (ventana o pastilla), así que ya mide el
  // tamaño correcto sin distinguir los dos casos a mano.
  const onDragPointerDown = useDragPosition({ position, setPosition, boxRef })

  // ── Redimensionar ──────────────────────────────────────────────────────────
  // `aspect-video` hace que el alto del video escale con el ancho, pero el
  // resto del chrome (header, controles, teléfono, marketing opcional) tiene
  // alto fijo. Medimos `chromeHeight` una sola vez al empezar el drag (no se
  // puede medir el DOM en cada move: cambiar el ancho es asíncrono, todavía
  // no repintó) y lo usamos para estimar el alto durante el resize sin
  // esperar al repintado. `usePointerGesture` (`@/hooks`) escribe
  // ancho/posición directo al DOM en cada move (mismo patrón que el medidor
  // de nivel: sin `setState` por evento) y compromete al store una sola vez,
  // al soltar — con listeners en `window` en vez de `setPointerCapture`,
  // porque como el ancho cambia el alto del box (aspect-video), el propio
  // handle se reflowea/mueve bajo el puntero en cada move y eso le hace
  // perder la captura al navegador a mitad de drag (confirmado
  // empíricamente).
  const onResizePointerDown = usePointerGesture<{
    startX: number
    startWidth: number
    chromeHeight: number
    startPosX: number
    startPosY: number
    width: number
    x: number
    y: number
  }>({
    onStart: (e) => {
      // La manija es hermana del header, no está anidada — defensivo, para
      // que su pointerdown nunca dispare también el drag del header.
      e.stopPropagation()
      return {
        startX: e.clientX,
        startWidth: width,
        chromeHeight:
          (boxRef.current?.offsetHeight ?? 0) - width * VIDEO_ASPECT,
        startPosX: position.x,
        startPosY: position.y,
        width,
        x: position.x,
        y: position.y,
      }
    },
    onMove: (e, s) => {
      const newWidth = Math.min(
        MAX_WIDTH,
        Math.max(MIN_WIDTH, s.startWidth + (e.clientX - s.startX)),
      )
      const estimatedHeight = s.chromeHeight + newWidth * VIDEO_ASPECT
      const maxX = Math.max(0, window.innerWidth - newWidth)
      const maxY = Math.max(0, window.innerHeight - estimatedHeight)
      const nx = Math.min(Math.max(0, s.startPosX), maxX)
      const ny = Math.min(Math.max(0, s.startPosY), maxY)
      const el = boxRef.current
      if (el) {
        el.style.width = `${newWidth}px`
        el.style.left = `${nx}px`
        el.style.top = `${ny}px`
      }
      return { ...s, width: newWidth, x: nx, y: ny }
    },
    onEnd: (s) => {
      setWidth(s.width)
      setPosition({ x: s.x, y: s.y })
    },
  })

  if (!mounted) {
    return null
  }

  // ── Esquinas (atajo de posición del modal, no un modo) ─────────────────────
  // Ya no reserva espacio para la tarjeta "Ruta de importación": desde que
  // esa tarjeta es su propia ventana flotante arrastrable (ver
  // `live-route-animation.tsx`), no vive fija en esta esquina — no hay
  // posición suya que "despejar" de antemano, un drag manual de cualquiera
  // de las dos gana igual que siempre.
  function pickCorner(corner: Corner) {
    const el = boxRef.current
    const w = el?.offsetWidth ?? width
    const h = el?.offsetHeight ?? 0
    const maxX = Math.max(0, window.innerWidth - w)
    const maxY = Math.max(0, window.innerHeight - h)
    const x =
      corner === 'tl' || corner === 'bl' ? CORNER_MARGIN : maxX - CORNER_MARGIN
    const y =
      corner === 'tl' || corner === 'tr' ? CORNER_MARGIN : maxY - CORNER_MARGIN
    setPosition({
      x: Math.min(Math.max(0, x), maxX),
      y: Math.min(Math.max(0, y), maxY),
    })
  }

  // ── Pastilla minimizada ──────────────────────────────────────────────────
  // Reemplaza al viejo lanzador "Cámara" (open/close/reopen, eliminados del
  // store): minimizar no corta el stream ni apaga la cámara, solo achica la
  // ventana a una pastilla que confirma que se sigue "al aire". Arrastrable
  // con el mismo `onDragPointerDown` que el header de la ventana expandida
  // — misma `position` persistida, el clamp ya usa el tamaño de la pastilla
  // porque `boxRef` apunta a este `div`, no al de la ventana grande. Los dos
  // controles interactivos de adentro (teléfono, restaurar) cortan la
  // propagación en su propio `pointerdown` para que arrastrar desde ahí no
  // inicie un gesto — un click simple sigue disparando su `onClick` normal.
  // Decisión: las dos pastillas (esta y la de `LiveRouteAnimation`) se
  // apilan si terminan en el mismo lugar — no hay avoidance automático,
  // igual que las ventanas expandidas nunca se esquivaron entre sí (ver el
  // comentario de `pickCorner` más abajo). Arrastrar cualquiera de las dos
  // la saca de encima de la otra.
  if (minimized) {
    return (
      <div
        ref={boxRef}
        onPointerDown={onDragPointerDown}
        style={{ left: position.x, top: position.y }}
        className="fixed z-50 flex cursor-grab touch-none items-center gap-2.5 rounded-full border border-(--color-line-strong) bg-(--color-surface) py-1.5 pr-1.5 pl-3 shadow-2xl active:cursor-grabbing"
      >
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-(--color-rust)"
        />
        <span className="flex h-3.5 w-9 shrink-0 items-end gap-0.5">
          {METER_BAR_COLOR.map((color, i) => (
            <span
              key={i}
              ref={(el) => {
                barsRef.current[i] = el
              }}
              className={cn(
                'h-full w-full origin-bottom rounded-[1.5px] transition-none',
                color,
              )}
              style={{ transform: 'scaleY(0.18)', opacity: 0.45 }}
            />
          ))}
        </span>
        {advisor.phone && (
          <a
            href={`tel:${advisor.phone.replace(/\s+/g, '')}`}
            onPointerDown={(e) => e.stopPropagation()}
            className="font-mono text-sm text-foreground"
          >
            {advisor.phone}
          </a>
        )}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setMinimized(false)}
          aria-label="Restaurar cámara"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-(--color-ink-soft) transition-colors hover:bg-(--color-surface-2)"
        >
          <Maximize2 size={14} />
        </button>
      </div>
    )
  }

  const isOn = status === 'on'

  return (
    <div
      ref={boxRef}
      style={{ left: position.x, top: position.y, width }}
      className="fixed z-50 overflow-hidden rounded-xl border border-(--color-line-strong) bg-(--color-surface) shadow-2xl"
    >
      {/* Cabecera / handle de arrastre */}
      <div
        onPointerDown={onDragPointerDown}
        className="flex cursor-grab touch-none items-center gap-1.5 border-b border-(--color-line) bg-(--color-surface-2) px-3 py-2 active:cursor-grabbing"
      >
        <span className="flex items-center gap-1.5 text-xs font-medium text-(--color-ink-soft)">
          <GripHorizontal size={14} /> Cámara
        </span>
      </div>

      {/* Cuerpo: preview o placeholder por estado */}
      <div className="relative aspect-video w-full bg-black">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={cn(
            'h-full w-full object-cover',
            isOn ? 'block' : 'hidden',
          )}
        />
        {!isOn && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-white/80">
            {status === 'requesting' ? (
              <>
                <Loader2 size={22} className="animate-spin" />
                <span>Solicitando permiso…</span>
              </>
            ) : status === 'denied' || status === 'error' ? (
              <>
                <VideoOff size={22} className="text-white/60" />
                <span>{errorMsg ?? 'Cámara no disponible.'}</span>
                <button
                  type="button"
                  onClick={start}
                  className="mt-1 rounded-full border border-white/40 px-3 py-1 text-white hover:bg-white/10"
                >
                  Reintentar
                </button>
              </>
            ) : (
              <>
                <VideoOff size={22} className="text-white/60" />
                <span>Cámara apagada</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Controles: encender/apagar (ícono) · mic ancho con medidor de 12 barras · ⚙ */}
      <div className="flex items-center gap-1.5 border-t border-(--color-line) px-2 py-2">
        <button
          type="button"
          onClick={isOn ? stop : start}
          aria-pressed={isOn}
          aria-label={isOn ? 'Apagar cámara' : 'Encender cámara'}
          className={cn(
            'inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-md border transition-colors',
            isOn
              ? 'border-(--color-line-strong) bg-(--color-surface) text-foreground hover:bg-(--color-surface-2)'
              : 'border-brand-600 bg-brand-500 text-white',
          )}
        >
          {isOn ? <VideoOff size={14} /> : <Video size={14} />}
        </button>

        <button
          type="button"
          onClick={toggleMic}
          disabled={!stream}
          aria-pressed={!micEnabled}
          aria-label={micEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
          className={cn(
            'inline-flex h-8 flex-1 items-center gap-2 rounded-md border px-2 transition-colors disabled:opacity-40',
            micEnabled
              ? 'border-(--color-line-strong) bg-(--color-surface) text-foreground hover:bg-(--color-surface-2)'
              : 'border-(--color-rust) bg-(--color-rust)/10 text-(--color-rust)',
          )}
        >
          {micEnabled ? (
            <Mic size={14} className="shrink-0" />
          ) : (
            <MicOff size={14} className="shrink-0" />
          )}
          <span className="flex h-4 flex-1 items-end gap-[2.5px]">
            {METER_BAR_COLOR.map((color, i) => (
              <span
                key={i}
                ref={(el) => {
                  barsRef.current[i] = el
                }}
                className={cn(
                  'h-full w-full origin-bottom rounded-[1.5px] transition-none',
                  color,
                )}
                style={{ transform: 'scaleY(0.18)', opacity: 0.45 }}
              />
            ))}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Configuración del modo live"
          className="inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-md border border-(--color-line-strong) bg-(--color-surface) text-foreground transition-colors hover:bg-(--color-surface-2)"
        >
          <Settings size={14} />
        </button>

        <button
          type="button"
          onClick={() => setMinimized(true)}
          aria-label="Minimizar cámara"
          className="inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-md border border-(--color-line-strong) bg-(--color-surface) text-foreground transition-colors hover:bg-(--color-surface-2)"
        >
          <Minus size={14} />
        </button>
      </div>

      {/* Teléfono del asesor: siempre visible si está cargado */}
      {advisor.phone && (
        <div className="border-t border-(--color-line) px-3 py-3 text-center">
          <a
            href={`tel:${advisor.phone.replace(/\s+/g, '')}`}
            className="block truncate font-mono text-lg font-medium tracking-tight text-foreground"
          >
            {advisor.phone}
          </a>
        </div>
      )}

      {/* Nombre + redes: opcional, controlado desde el modal de configuración */}
      {showMarketing && <LiveMarketing advisor={advisor} />}

      {/* Manija de redimensionar: 220-520px, mantiene 16:9 (aspect-video) */}
      <div
        onPointerDown={onResizePointerDown}
        aria-label="Redimensionar cámara"
        className="absolute right-0 bottom-0 flex h-6 w-6 touch-none items-end justify-end p-1.5 text-(--color-ink-faint) cursor-nwse-resize"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden="true"
          className="opacity-60"
        >
          <path
            d="M11 3L3 11M11 7l-4 4"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <LiveSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onPickCorner={pickCorner}
      />
    </div>
  )
}
