import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

// Runtime de la cámara del Modo Live (puro cliente, NO cookie). Solo se persiste
// posición + deviceIds; el MediaStream nunca se persiste.

export type CameraStatus = 'off' | 'requesting' | 'on' | 'denied' | 'error'

export const MIN_WIDTH = 220
export const MAX_WIDTH = 520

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
      }),
    },
  ),
)
