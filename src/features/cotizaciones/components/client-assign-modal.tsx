'use client'

import { Modal } from '@/components/ui/modal'
import { LeadCombobox } from '@/features/leads/components/lead-combobox'
import type { SelectedLead } from '@/features/cotizaciones/types'

/** Modal compartido (USA + China) para asignar / quitar el cliente (lead). */
export function ClientAssignModal({
  open,
  onClose,
  selectedLead,
  onLeadChange,
}: {
  open: boolean
  onClose: () => void
  selectedLead: SelectedLead
  onLeadChange: (lead: SelectedLead) => void
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Asignar cliente / lead"
      size="full"
    >
      <LeadCombobox
        value={selectedLead}
        onChange={(lead) => {
          onLeadChange(lead)
          if (lead) {
            onClose()
          }
        }}
      />
      {selectedLead && (
        <button
          type="button"
          onClick={() => {
            onLeadChange(null)
            onClose()
          }}
          className="mt-3 w-full text-center text-sm text-red-500 hover:text-red-600"
        >
          Quitar cliente asignado
        </button>
      )}
    </Modal>
  )
}
