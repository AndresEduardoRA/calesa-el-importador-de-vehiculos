'use client'

import {
  AlertTriangle,
  BellOff,
  BellRing,
  CheckCircle2,
  Loader2,
  MonitorOff,
  Send,
  ShieldOff,
  Smartphone,
} from 'lucide-react'
import { isIOS, usePushSubscription } from '@/hooks/use-push-subscription'

/**
 * Panel de estado de las notificaciones push, visible siempre (no en un
 * `title`) en la campanita. Siete estados posibles, cada uno con su propio
 * texto y — cuando aplica — su acción, para que a nadie le vuelva a pasar lo
 * que documenta `docs/diagnostico-push.md`: tres meses sin una sola
 * suscripción y ningún lugar donde ver por qué. `browser-error` no tiene
 * botón de Reintentar a propósito: es el navegador el que no puede, no algo
 * que un segundo intento vaya a arreglar.
 */
export function PushStatus() {
  const push = usePushSubscription()

  if (push.state === 'loading') {
    return (
      <div className="flex items-center gap-2 border-b border-(--color-line) px-4 py-3 text-xs text-(--color-ink-faint)">
        <Loader2 size={14} className="animate-spin" />
        Comprobando el estado de las notificaciones…
      </div>
    )
  }

  if (push.state === 'unsupported') {
    return (
      <StatusRow
        icon={<AlertTriangle size={16} />}
        tone="rust"
        text="Este navegador no soporta notificaciones push. Probá con Chrome o
          Safari actualizados."
      />
    )
  }

  if (push.state === 'ios-unsupported') {
    return (
      <StatusRow
        icon={<Smartphone size={16} />}
        tone="copper"
        text="En iPhone/iPad, Safari solo permite notificaciones push si esta
          app está agregada a la pantalla de inicio. Tocá el ícono de
          compartir (el cuadrado con la flecha hacia arriba) → «Agregar a
          pantalla de inicio», abrí el CRM desde ese ícono y volvé a entrar
          acá."
      />
    )
  }

  if (push.state === 'denied') {
    return (
      <StatusRow
        icon={<ShieldOff size={16} />}
        tone="rust"
        text={
          isIOS()
            ? 'Bloqueaste las notificaciones para esta app. Para revertirlo: Ajustes del iPhone → buscá esta app en la lista → Notificaciones → activalas. Después volvé acá.'
            : 'Bloqueaste las notificaciones para este sitio. Para revertirlo: mantené presionado el ícono de la app (o abrí los tres puntos del navegador) → Información de la app / del sitio → Notificaciones → activalas. Después volvé acá.'
        }
      />
    )
  }

  if (push.state === 'error') {
    return (
      <div className="border-b border-(--color-line) px-4 py-3">
        <StatusRow
          icon={<AlertTriangle size={16} />}
          tone="rust"
          text={push.error ?? 'No se pudo activar el push.'}
        />
        <button
          onClick={push.subscribe}
          className="btn btn-copper mt-2 min-h-11 w-full justify-center text-sm"
        >
          Reintentar
        </button>
      </div>
    )
  }

  if (push.state === 'browser-error') {
    return (
      <StatusRow
        icon={<MonitorOff size={16} />}
        tone="copper"
        text="Este navegador no puede activar notificaciones push: le faltan
          las claves de Google que necesita para el servicio de push (pasa en
          builds de Chromium de Linux — Snap, Flatpak, paquetes de la
          distro). No es un problema de la app ni de tu cuenta: probá desde
          el celular o desde una instalación oficial de Chrome, Firefox o
          Safari."
      />
    )
  }

  if (push.state === 'unsubscribed') {
    return (
      <div className="border-b border-(--color-line) px-4 py-3">
        <StatusRow
          icon={<BellOff size={16} />}
          tone={undefined}
          text="Las notificaciones push están desactivadas. Activalas para
            enterarte al instante de leads nuevos, cambios de estado y
            recordatorios."
        />
        <button
          onClick={push.subscribe}
          className="btn btn-copper mt-2 min-h-11 w-full justify-center text-sm"
        >
          Activar notificaciones
        </button>
      </div>
    )
  }

  // push.state === 'subscribed'
  return (
    <div className="border-b border-(--color-line) px-4 py-3">
      <StatusRow
        icon={<BellRing size={16} />}
        tone="pine"
        text="Notificaciones push activadas en este dispositivo."
      />
      <div className="mt-2 flex gap-2">
        <button
          onClick={push.sendTest}
          disabled={push.testState === 'sending'}
          className="btn btn-ghost min-h-11 flex-1 justify-center gap-1.5 text-sm"
        >
          {push.testState === 'sending' ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Send size={14} />
          )}
          Enviarme una de prueba
        </button>
        <button
          onClick={push.unsubscribe}
          className="btn btn-ghost min-h-11 justify-center text-sm"
        >
          Desactivar
        </button>
      </div>
      {push.testMessage && (
        <p
          className={`mt-2 flex items-start gap-1.5 text-xs ${
            push.testState === 'error'
              ? 'text-(--color-rust-ink)'
              : 'text-(--color-pine-ink)'
          }`}
        >
          {push.testState === 'error' ? (
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          ) : (
            <CheckCircle2 size={13} className="mt-0.5 shrink-0" />
          )}
          {push.testMessage}
        </p>
      )}
    </div>
  )
}

function StatusRow({
  icon,
  text,
  tone,
}: {
  icon: React.ReactNode
  text: string
  tone: 'pine' | 'copper' | 'rust' | undefined
}) {
  const toneClass =
    tone === 'pine'
      ? 'text-(--color-pine-ink)'
      : tone === 'copper'
        ? 'text-(--color-copper-ink)'
        : tone === 'rust'
          ? 'text-(--color-rust-ink)'
          : 'text-(--color-ink-soft)'

  return (
    <div className={`flex items-start gap-2 text-xs leading-snug ${toneClass}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span>{text}</span>
    </div>
  )
}
