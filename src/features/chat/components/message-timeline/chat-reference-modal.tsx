'use client'

import { useState, useTransition } from 'react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { SegmentedControl } from '@/components/ui/segmented-control'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import { LeadCombobox } from '@/features/leads/components/lead-combobox'
import {
  QuoteReferenceCombobox,
  type QuoteReferencePick,
} from '@/features/cotizaciones/components/quote-reference-combobox'
import { sendReferenceMessage } from '@/features/chat/actions/message-actions'

type ReferenceKind = 'vehicle' | 'lead' | 'quote'

const TABS = [
  { value: 'vehicle', label: 'Vehículo' },
  { value: 'lead', label: 'Lead' },
  { value: 'quote', label: 'Cotización' },
] as const

/**
 * Modal "Referenciar", hermano de `ChatCreateModal` — mismo patrón de
 * inserción (botón del compositor → modal → elegís → se manda), pero acá no
 * se crea nada: se apunta a un vehículo/lead/cotización que ya existe. Por
 * eso no hay `<form action={fn}>` ni el reset de React 19 del que se cuida
 * `ChatCreateModal` — es un picker simple, `sendReferenceMessage` se llama
 * directo desde el botón.
 *
 * Queda ABIERTO después de enviar (en vez de cerrar) para poder mandar
 * "varias referencias en un mismo envío": cada `Enviar` es un
 * `sendReferenceMessage` de una sola fila, en secuencia — no hay variante
 * batch (ver esa función). El usuario cierra con "Listo" cuando terminó; si
 * además quiere texto junto a las referencias, lo escribe en el compositor
 * de siempre, que sigue montado detrás.
 *
 * Solo vehículos de `public.vehicles` (USA) en esta entrega — ver README de
 * `chat`, límite conocido.
 */
export function ChatReferenceModal({
  conversationId,
  onClose,
}: {
  conversationId: string
  onClose: () => void
}) {
  const [tab, setTab] = useState<ReferenceKind>('vehicle')
  const [vehicle, setVehicle] = useState<VehiclePick>(null)
  const [lead, setLead] = useState<{ id: string; name: string } | null>(null)
  const [quote, setQuote] = useState<QuoteReferencePick>(null)
  const [sent, setSent] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const selected = tab === 'vehicle' ? vehicle : tab === 'lead' ? lead : quote
  const selectedLabel =
    tab === 'vehicle'
      ? vehicle?.name
      : tab === 'lead'
        ? lead?.name
        : quote?.label

  function handleSend() {
    if (!selected || !selectedLabel) {
      return
    }
    startTransition(async () => {
      const res = await sendReferenceMessage(conversationId, tab, selected.id)
      if (res.error) {
        setError(res.error)
        return
      }
      setError(null)
      setSent((prev) => [...prev, selectedLabel])
      if (tab === 'vehicle') {
        setVehicle(null)
      } else if (tab === 'lead') {
        setLead(null)
      } else {
        setQuote(null)
      }
    })
  }

  return (
    <Modal open onClose={onClose} title="Referenciar">
      <div className="space-y-4">
        {error && <p className="text-sm text-(--color-rust-ink)">{error}</p>}

        <SegmentedControl
          options={TABS}
          value={tab}
          onChange={(v) => setTab(v as ReferenceKind)}
          ariaLabel="Qué referenciar"
        />

        {tab === 'vehicle' && (
          <Field label="Vehículo">
            <VehicleCombobox
              value={vehicle}
              onChange={setVehicle}
              placeholder="Elegir vehículo…"
            />
          </Field>
        )}
        {tab === 'lead' && (
          <Field label="Lead">
            <LeadCombobox value={lead} onChange={setLead} />
          </Field>
        )}
        {tab === 'quote' && (
          <Field label="Cotización">
            <QuoteReferenceCombobox value={quote} onChange={setQuote} />
          </Field>
        )}

        {sent.length > 0 && (
          <ul className="space-y-1 rounded-lg bg-(--color-surface-2) p-3 text-xs text-(--color-ink-soft)">
            {sent.map((label, i) => (
              <li key={i}>✓ Enviado: {label}</li>
            ))}
          </ul>
        )}

        <div className="flex justify-end gap-2 border-t border-(--color-line) pt-4">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Listo
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={pending || !selected}
            className="btn btn-primary"
          >
            Enviar
          </button>
        </div>
      </div>
    </Modal>
  )
}
