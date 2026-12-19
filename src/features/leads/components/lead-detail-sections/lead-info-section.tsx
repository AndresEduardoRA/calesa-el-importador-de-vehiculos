import { UserRound } from 'lucide-react'
import { AccordionSection } from '@/components/ui/accordion-section'
import type { LeadDetail } from '@/features/leads/queries/lead-detail'
import { LeadContact } from './lead-contact'
import { LeadInfoBlock } from './lead-info-block'
import { LeadNotes } from './lead-notes'
import { hasPersonalData, LeadPersonalData } from './lead-personal-data'

/**
 * La primera sección de la columna de la ficha, abierta: lo que más se mira, en
 * orden. Un bloque sin datos no se dibuja; `addNotes` y `tags` llegan sólo si
 * quien mira puede escribir el lead.
 */
export function LeadInfoSection({
  lead,
  leadPhones,
  hasAccess,
  addNotes,
  tags,
}: {
  lead: LeadDetail['lead']
  leadPhones: LeadDetail['leadPhones']
  hasAccess: boolean
  addNotes: React.ReactNode
  tags: React.ReactNode
}) {
  const hasNotes = !!lead.notes?.trim()

  return (
    <AccordionSection
      title="Información del lead"
      icon={<UserRound size={16} className="text-(--color-copper)" />}
      defaultOpen
    >
      <div className="divide-y divide-(--color-line)">
        <LeadInfoBlock title="Contacto">
          <LeadContact
            leadPhones={leadPhones}
            fallbackPhone={lead.primary_phone}
            hasAccess={hasAccess}
          />
        </LeadInfoBlock>

        {(hasNotes || addNotes) && (
          <LeadInfoBlock title="Notas">
            {hasNotes ? <LeadNotes lead={lead} /> : addNotes}
          </LeadInfoBlock>
        )}

        {tags && <LeadInfoBlock title="Etiquetas">{tags}</LeadInfoBlock>}

        {hasPersonalData(lead) && (
          <LeadInfoBlock title="Datos">
            <LeadPersonalData lead={lead} />
          </LeadInfoBlock>
        )}
      </div>
    </AccordionSection>
  )
}
