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
import {
  LiveMarketing,
  type LiveAdvisor,
} from '@/features/live/components/live-marketing'
import {
  LiveSettingsModal,
  type Corner,
} from '@/features/live/components/live-settings-modal'
import {
  ROUTE_CARD_HEIGHT,
  ROUTE_CARD_MARGIN,
} from '@/features/live/components/live-route-animation'
import { cn } from '@/lib/utils'

const CORNER_MARGIN = 16
// Respiro entre la ventana (mandada a la esquina inferior derecha) y la
// tarjeta "Ruta de importación", que vive fija en esa misma esquina.
const ROUTE_CARD_GAP = 12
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
  const drag = useRef<{
    startX: number
    startY: number
    origX: number
    origY: number
  } | null>(null)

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

  if (!mounted) {
    return null
  }

  // ── Arrastre ───────────────────────────────────────────────────────────────
  function onPointerDown(e: React.PointerEvent) {
    drag.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: position.x,
      origY: position.y,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current) {
      return
    }
    const el = boxRef.current
    const w = el?.offsetWidth ?? width
    const h = el?.offsetHeight ?? 0
    const maxX = Math.max(0, window.innerWidth - w)
    const maxY = Math.max(0, window.innerHeight - h)
    const x = drag.current.origX + (e.clientX - drag.current.startX)
    const y = drag.current.origY + (e.clientY - drag.current.startY)
    setPosition({
      x: Math.min(Math.max(0, x), maxX),
      y: Math.min(Math.max(0, y), maxY),
    })
  }

  function onPointerUp(e: React.PointerEvent) {
    drag.current = null
    e.currentTarget.releasePointerCapture(e.pointerId)
  }

  // ── Redimensionar ──────────────────────────────────────────────────────────
  // `aspect-video` hace que el alto del video escale con el ancho, pero el
  // resto del chrome (header, controles, teléfono, marketing opcional) tiene
  // alto fijo. Medimos `chromeHeight` una sola vez al empezar el drag (no se
  // puede medir el DOM en cada move: cambiar el ancho es asíncrono, todavía
  // no repintó) y lo usamos para estimar el alto durante el resize sin
  // esperar al repintado.
  //
  // Usa listeners en `window` en vez de `setPointerCapture` en el handle:
  // como el ancho cambia el alto del box (aspect-video), el propio handle
  // se reflowea/mueve bajo el puntero en cada move — confirmado
  // empíricamente que eso le hace perder el pointer capture al navegador a
  // mitad de drag (se frena en el primer move). Escuchar en `window` no
  // depende de que el puntero siga sobre un elemento que se está moviendo
  // debajo suyo. El ancho/posición "en vivo" se escriben directo al DOM
  // (mismo patrón que el medidor de nivel: sin `setState` por evento) y se
  // comprometen al store una sola vez, al soltar.
  function onResizeDown(e: React.PointerEvent) {
    e.stopPropagation()
    const startX = e.clientX
    const startWidth = width
    const chromeHeight =
      (boxRef.current?.offsetHeight ?? 0) - width * VIDEO_ASPECT
    const startPosX = position.x
    const startPosY = position.y
    let liveWidth = width
    let liveX = position.x
    let liveY = position.y

    function handleMove(ev: PointerEvent) {
      const newWidth = Math.min(
        MAX_WIDTH,
        Math.max(MIN_WIDTH, startWidth + (ev.clientX - startX)),
      )
      const estimatedHeight = chromeHeight + newWidth * VIDEO_ASPECT
      const maxX = Math.max(0, window.innerWidth - newWidth)
      const maxY = Math.max(0, window.innerHeight - estimatedHeight)
      const nx = Math.min(Math.max(0, startPosX), maxX)
      const ny = Math.min(Math.max(0, startPosY), maxY)
      liveWidth = newWidth
      liveX = nx
      liveY = ny
      const el = boxRef.current
      if (el) {
        el.style.width = `${newWidth}px`
        el.style.left = `${nx}px`
        el.style.top = `${ny}px`
      }
    }

    function handleUp() {
      setWidth(liveWidth)
      setPosition({ x: liveX, y: liveY })
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
  }

  // ── Esquinas (atajo de posición del modal, no un modo) ─────────────────────
  function pickCorner(corner: Corner) {
    const el = boxRef.current
    const w = el?.offsetWidth ?? width
    const h = el?.offsetHeight ?? 0
    const maxX = Math.max(0, window.innerWidth - w)
    const maxY = Math.max(0, window.innerHeight - h)
    const x =
      corner === 'tl' || corner === 'bl' ? CORNER_MARGIN : maxX - CORNER_MARGIN
    let y =
      corner === 'tl' || corner === 'tr' ? CORNER_MARGIN : maxY - CORNER_MARGIN
    // La tarjeta "Ruta de importación" vive fija en esa misma esquina — si
    // está visible, reservamos su alto arriba de ella para que no queden
    // una encima de la otra. Es un atajo de posición puntual, como las otras
    // 3 esquinas: no impide que un drag manual las vuelva a superponer.
    if (corner === 'br' && useLiveCameraStore.getState().showRouteAnimation) {
      y = Math.min(
        y,
        maxY - (ROUTE_CARD_MARGIN + ROUTE_CARD_HEIGHT + ROUTE_CARD_GAP),
      )
    }
    setPosition({
      x: Math.min(Math.max(0, x), maxX),
      y: Math.min(Math.max(0, y), maxY),
    })
  }

  // ── Pastilla minimizada ──────────────────────────────────────────────────
  // Reemplaza al viejo lanzador "Cámara" (open/close/reopen, eliminados del
  // store): minimizar no corta el stream ni apaga la cámara, solo achica la
  // ventana a una pastilla que confirma que se sigue "al aire".
  if (minimized) {
    return (
      <div
        ref={boxRef}
        style={{ left: position.x, top: position.y }}
        className="fixed z-50 flex items-center gap-2.5 rounded-full border border-(--color-line-strong) bg-(--color-surface) py-1.5 pr-1.5 pl-3 shadow-2xl"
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
            className="font-mono text-sm text-foreground"
          >
            {advisor.phone}
          </a>
        )}
        <button
          type="button"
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
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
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
        onPointerDown={onResizeDown}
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
