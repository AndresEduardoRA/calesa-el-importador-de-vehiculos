'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  Camera,
  GripHorizontal,
  Loader2,
  Settings,
} from 'lucide-react'
import { useLiveCameraStore } from '@/lib/layout/live-camera-store'
import {
  LiveMarketing,
  type LiveAdvisor,
} from '@/features/live/components/live-marketing'
import { LiveSettingsModal } from '@/features/live/components/live-settings-modal'
import { cn } from '@/lib/utils'

const BOX_WIDTH = 288 // w-72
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
    open,
    position,
    showMarketing,
    start,
    stop,
    reopen,
    toggleMic,
    refreshDevices,
    setPosition,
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

  // Conecta el MediaStream al elemento <video>.
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream
    }
  }, [stream])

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
    const w = el?.offsetWidth ?? BOX_WIDTH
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

  // ── Lanzador colapsado ───────────────────────────────────────────────────
  if (!open) {
    return (
      <button
        type="button"
        onClick={reopen}
        aria-label="Abrir cámara"
        className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-full border border-brand-600 bg-brand-500 px-4 py-2 text-sm font-medium text-white shadow-lg"
      >
        <Camera size={16} /> Cámara
      </button>
    )
  }

  const isOn = status === 'on'

  return (
    <div
      ref={boxRef}
      style={{ left: position.x, top: position.y, width: BOX_WIDTH }}
      className="fixed z-50 overflow-hidden rounded-xl border border-(--color-line-strong) bg-(--color-surface) shadow-2xl"
    >
      {/* Cabecera / handle de arrastre */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="flex cursor-grab touch-none items-center justify-between gap-2 border-b border-(--color-line) bg-(--color-surface-2) px-3 py-2 active:cursor-grabbing"
      >
        <span className="flex items-center gap-1.5 text-xs font-medium text-(--color-ink-soft)">
          <GripHorizontal size={14} /> Cámara
        </span>
        {/* <button
          type="button"
          onClick={close}
          aria-label="Cerrar cámara"
          className="rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-rust)/10 hover:text-(--color-rust)"
        >
          <X size={15} />
        </button> */}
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
      </div>

      {/* Teléfono del asesor: siempre visible si está cargado */}
      {advisor.phone && (
        <div className="border-t border-(--color-line) px-3 py-3 text-center">
          <a
            href={`tel:${advisor.phone.replace(/\s+/g, '')}`}
            className="font-mono text-lg font-medium tracking-tight text-foreground"
          >
            {advisor.phone}
          </a>
        </div>
      )}

      {/* Nombre + redes: opcional, controlado desde el modal de configuración */}
      {showMarketing && <LiveMarketing advisor={advisor} />}

      <LiveSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  )
}
