'use client'

import { useState } from 'react'
import { Info } from 'lucide-react'
import { Modal } from '@/components/ui/modal'

export interface InfoModalBullet {
  k: string
  v: string
}

/**
 * El botón "?" del mockup: explica cómo se cuenta un número, con el `Modal`
 * genérico en vez de un tooltip — el texto es largo (varios párrafos y una
 * lista de definiciones), no cabe en uno. No reusa `InfoButton`
 * (`@/components/layout/info-button`): ese es de un solo párrafo de texto
 * plano para labels de formulario, y pinta con clases sin token (`text-black`)
 * que no conmutan de tema.
 */
export function InfoModalButton({
  label,
  subtitle,
  paragraphs,
  bullets,
}: {
  label: string
  subtitle?: string
  paragraphs: string[]
  bullets?: InfoModalBullet[]
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Cómo se cuenta: ${label}`}
        className="inline-flex shrink-0 items-center text-(--color-ink-faint) transition-colors hover:text-(--color-copper-ink)"
      >
        <Info size={14} />
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        {...(subtitle ? { subtitle } : {})}
      >
        {paragraphs.map((p) => (
          <p key={p} className="mb-3 text-sm leading-6 text-(--color-ink-soft)">
            {p}
          </p>
        ))}

        {bullets && bullets.length > 0 && (
          <div className="mt-1 flex flex-col gap-2.5">
            {bullets.map((b) => (
              <div
                key={b.k}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-2.5 border-t border-(--color-line) pt-2.5"
              >
                <span className="whitespace-nowrap text-sm font-medium">
                  {b.k}
                </span>
                <span className="text-sm leading-5 text-(--color-ink-faint)">
                  {b.v}
                </span>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  )
}
