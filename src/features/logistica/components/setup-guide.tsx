import Link from 'next/link'
import { Check, Circle } from 'lucide-react'
import type { LogisticsSetupStatus } from '../queries/setup-status'

interface SetupStep {
  label: string
  done: boolean
  href?: string
  cta?: string
}

/**
 * Guía de arranque de la Bandeja del día: puertos → navieras/forwarders →
 * primer embarque. Sólo la monta `page.tsx`, y sólo mientras falte un paso —
 * acá no se decide cuándo mostrarla, sólo cómo dibujar los tres pasos que
 * recibe.
 *
 * El paso de "primer embarque" viaja sin `href` cuando el caller no tiene
 * `canWriteShipments`: el paso se ve, pero no ofrece una acción que esa
 * perspectiva no puede ejecutar. Los pasos de puertos/navieras siempre traen
 * link — enlazar a `/configuracion` es seguro para cualquiera que llegue a
 * ver esta pantalla (la sección entera ya exige perspectiva admin/owner).
 */
export function SetupGuide({
  status,
  canCreateShipment,
}: {
  status: LogisticsSetupStatus
  canCreateShipment: boolean
}) {
  const steps: SetupStep[] = [
    {
      label: 'Puertos',
      done: Boolean(status.hasPorts),
      href: '/configuracion/puertos',
      cta: 'Administrar puertos',
    },
    {
      label: 'Navieras y forwarders',
      done: Boolean(status.hasCarriers),
      href: '/configuracion/contactos',
      cta: 'Administrar navieras',
    },
    {
      label: 'Primer embarque',
      done: Boolean(status.hasShipments),
      ...(canCreateShipment
        ? { href: '/logistica/embarques', cta: 'Crear embarque' }
        : {}),
    },
  ]

  return (
    <div className="rounded border border-dashed border-(--color-line-strong) bg-(--color-surface)/50 px-5 py-4">
      <p className="text-sm font-semibold">Antes de empezar</p>
      <p className="mt-0.5 text-sm text-(--color-ink-soft)">
        Tres pasos para que la logística tenga con qué trabajar.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2.5 text-sm">
            {step.done ? (
              <Check size={16} className="shrink-0 text-(--color-pine-ink)" />
            ) : (
              <Circle size={16} className="shrink-0 text-(--color-ink-faint)" />
            )}
            <span
              className={
                step.done ? 'text-(--color-ink-soft) line-through' : ''
              }
            >
              {step.label}
            </span>
            {!step.done && step.href && (
              <Link
                href={step.href}
                className="ml-auto text-xs font-medium text-(--color-copper-ink) hover:underline"
              >
                {step.cta}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
