import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

// Runtime de la cámara del Modo Live (puro cliente, NO cookie). Se persiste
// posición/tamaño/minimizado de las dos ventanas flotantes (cámara y tarjeta
// de ruta) + deviceIds + flags de escenografía; el MediaStream nunca se
// persiste (ver `partialize`).

export type CameraStatus = 'off' | 'requesting' | 'on' | 'denied' | 'error'

export const MIN_WIDTH = 220
export const MAX_WIDTH = 520

// Escala de la tarjeta "Ruta de importación" (`transform: scale`, no cambia
// su ancho de layout — ver README de `live`). El piso 0.8 deja el rótulo del
// header (9.5px base) en ~7.6px, todavía legible.
export const MIN_ROUTE_SCALE = 0.8
export const MAX_ROUTE_SCALE = 1.6

interface LiveCameraState {
  // Runtime (no persistido)
  stream: MediaStream | null
  status: CameraStatus
  errorMsg: string | null
  cameras: MediaDeviceInfo[]
  mics: MediaDeviceInfo[]
  micEnabled: boolean
  // Persistido
  camDeviceId: string | null
  micDeviceId: string | null
  position: { x: number; y: number }
  width: number
  minimized: boolean
  showMarketing: boolean
  showParticles: boolean
  showRouteAnimation: boolean
  streamStartedAt: number | null
  // Ventana flotante de la tarjeta "Ruta de importación" — hermana de la de
  // la cámara, mismo trío posición/escala-tamaño/minimizado. `routePosition`
  // en `null` significa "todavía no se posicionó": el componente calcula un
  // default (esquina inferior derecha) contra el viewport real en el primer
  // mount y lo persiste ahí, porque el store no puede conocer `window` al
  // definir su estado inicial.
  routePosition: { x: number; y: number } | null
  routeScale: number
  routeMinimized: boolean
  // Acciones
  start: () => Promise<void>
  stop: () => void
  setCamDevice: (id: string) => Promise<void>
  setMicDevice: (id: string) => Promise<void>
  toggleMic: () => void
  refreshDevices: () => Promise<void>
  setPosition: (p: { x: number; y: number }) => void
  setWidth: (w: number) => void
  setMinimized: (v: boolean) => void
  setShowMarketing: (v: boolean) => void
  setShowParticles: (v: boolean) => void
  setShowRouteAnimation: (v: boolean) => void
  setStreamStartedAt: (t: number | null) => void
  setRoutePosition: (p: { x: number; y: number }) => void
  setRouteScale: (s: number) => void
  setRouteMinimized: (v: boolean) => void
}

// Storage neutro para SSR (cuando no hay window/localStorage).
const noopStorage: Storage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  clear: () => {},
  key: () => null,
  length: 0,
}

export const useLiveCameraStore = create<LiveCameraState>()(
  persist(
    (set, get) => ({
      stream: null,
      status: 'off',
      errorMsg: null,
      cameras: [],
      mics: [],
      micEnabled: true,
      camDeviceId: null,
      micDeviceId: null,
      position: { x: 24, y: 96 },
      width: 288,
      minimized: false,
      showMarketing: false,
      showParticles: true,
      showRouteAnimation: true,
      streamStartedAt: null,
      routePosition: null,
      routeScale: 1,
      routeMinimized: false,

      start: async () => {
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices?.getUserMedia
        ) {
          set({
            status: 'error',
            errorMsg: 'Cámara no disponible en este navegador.',
          })
          return
        }
        // Corta cualquier stream previo antes de re-adquirir.
        get()
          .stream?.getTracks()
          .forEach((t) => t.stop())
        set({ status: 'requesting', errorMsg: null, stream: null })
        const { camDeviceId, micDeviceId, micEnabled } = get()
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: camDeviceId ? { deviceId: { exact: camDeviceId } } : true,
            audio: micDeviceId ? { deviceId: { exact: micDeviceId } } : true,
          })
          stream.getAudioTracks().forEach((t) => (t.enabled = micEnabled))
          set({ stream, status: 'on', errorMsg: null })
          // Tras conceder permiso, los labels de dispositivos ya están disponibles.
          await get().refreshDevices()
        } catch (e) {
          const name = e instanceof DOMException ? e.name : ''
          const denied = name === 'NotAllowedError' || name === 'SecurityError'
          set({
            stream: null,
            status: denied ? 'denied' : 'error',
            errorMsg: denied
              ? 'Permiso de cámara/micrófono denegado.'
              : name === 'NotFoundError'
                ? 'No se encontró cámara o micrófono.'
                : 'No se pudo acceder a la cámara.',
          })
        }
      },

      stop: () => {
        get()
          .stream?.getTracks()
          .forEach((t) => t.stop())
        set({ stream: null, status: 'off', errorMsg: null })
      },

      setCamDevice: async (id) => {
        set({ camDeviceId: id })
        if (get().status === 'on' || get().status === 'requesting') {
          await get().start()
        }
      },

      setMicDevice: async (id) => {
        set({ micDeviceId: id })
        if (get().status === 'on' || get().status === 'requesting') {
          await get().start()
        }
      },

      toggleMic: () => {
        const micEnabled = !get().micEnabled
        get()
          .stream?.getAudioTracks()
          .forEach((t) => (t.enabled = micEnabled))
        set({ micEnabled })
      },

      refreshDevices: async () => {
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices?.enumerateDevices
        ) {
          return
        }
        try {
          const devices = await navigator.mediaDevices.enumerateDevices()
          set({
            cameras: devices.filter((d) => d.kind === 'videoinput'),
            mics: devices.filter((d) => d.kind === 'audioinput'),
          })
        } catch {
          // enumerateDevices puede fallar sin permisos; se ignora silenciosamente.
        }
      },

      setPosition: (position) => set({ position }),
      setWidth: (w) =>
        set({ width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w)) }),
      setMinimized: (minimized) => set({ minimized }),

      setShowMarketing: (showMarketing) => set({ showMarketing }),
      setShowParticles: (showParticles) => set({ showParticles }),
      setShowRouteAnimation: (showRouteAnimation) =>
        set({ showRouteAnimation }),
      setStreamStartedAt: (streamStartedAt) => set({ streamStartedAt }),

      setRoutePosition: (routePosition) => set({ routePosition }),
      setRouteScale: (s) =>
        set({
          routeScale: Math.min(MAX_ROUTE_SCALE, Math.max(MIN_ROUTE_SCALE, s)),
        }),
      setRouteMinimized: (routeMinimized) => set({ routeMinimized }),
    }),
    {
      name: 'live-camera',
      storage: createJSONStorage(() =>
        typeof window !== 'undefined' ? window.localStorage : noopStorage,
      ),
      partialize: (s) => ({
        camDeviceId: s.camDeviceId,
        micDeviceId: s.micDeviceId,
        position: s.position,
        width: s.width,
        minimized: s.minimized,
        showMarketing: s.showMarketing,
        showParticles: s.showParticles,
        showRouteAnimation: s.showRouteAnimation,
        streamStartedAt: s.streamStartedAt,
        routePosition: s.routePosition,
        routeScale: s.routeScale,
        routeMinimized: s.routeMinimized,
      }),
    },
  ),
)
