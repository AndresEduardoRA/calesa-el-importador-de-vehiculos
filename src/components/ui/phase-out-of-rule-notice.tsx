import { TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  docHint,
  FIELD_HINT,
  outOfRuleSentence,
  outOfRuleTitle,
  type EntityOutOfRule,
} from '@/lib/phase-out-of-rule'

/**
 * El aviso de la ficha de una entidad (vehículo USA, unidad China, repuesto) que está **fuera de
 * regla** (H3, docs/auditoria-coherencia.md): parada en una fase sin cumplir lo que ésta pide de forma
 * bloqueante. Dice qué le falta en el mismo lenguaje que «Para pasar a…» («Para cumplir «X» falta A y B»)
 * y cómo se arregla cada cosa.
 *
 * **No bloquea nada y no es una acción**: la entidad sigue en su fase y se edita con normalidad —es lo
 * que decidió el dueño—. Lo que está acá lo calculó la base, con el mismo evaluador que la RPC de cambio
 * de fase: esto sólo lo dice. Presentacional: lo monta cada ficha con lo que su página leyó.
 */
export function PhaseOutOfRuleNotice({
  outOfRule,
  fieldDetails = {},
  docDetails = {},
  className,
}: {
  outOfRule: EntityOutOfRule
  /**
   * Etiqueta de un dato → lo que la ficha sabe decir de él en vez de «falta, cargalo» (USA: el
   * detalle del umbral de chapería, «Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)»).
   */
  fieldDetails?: Readonly<Record<string, string>>
  /**
   * Etiqueta de un documento (la de `docs`, tal cual) → lo que la ficha sabe decir de él en vez de
   * «falta, subilo…» (USA: «venció el 12/11, subí uno nuevo y aprobalo en Documentos», de
   * `vehicle_out_of_rule_expired_docs`). China y repuestos no lo pasan: no tienen vencimiento.
   */
  docDetails?: Readonly<Record<string, string>>
  className?: string
}) {
  const { phaseName, fields, docs } = outOfRule
  return (
    <section
      role="status"
      aria-label="Fuera de regla"
      data-testid="phase-out-of-rule"
      className={cn(
        'rounded-xl border border-(--color-rust-ink)/30 bg-(--color-rust-soft) px-4 py-3',
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <TriangleAlert
          size={14}
          className="flex-none text-(--color-rust-ink)"
          aria-hidden
        />
        <h3 className="m-0 text-[13px] font-semibold text-(--color-rust-ink)">
          {outOfRuleTitle(phaseName)}
        </h3>
      </div>
      <p className="m-0 mt-1 text-[12.5px] leading-relaxed text-(--color-ink)">
        {outOfRuleSentence(phaseName, { fields, docs })}
      </p>
      <ul className="m-0 mt-1.5 list-none space-y-0.5 p-0">
        {fields.map((label) => (
          <li key={`f-${label}`} className="text-[12.5px] text-(--color-ink)">
            <span className="font-medium text-(--color-rust-ink)">{label}</span>
            : {fieldDetails[label] ?? FIELD_HINT}
          </li>
        ))}
        {docs.map((doc) => (
          <li key={`d-${doc}`} className="text-[12.5px] text-(--color-ink)">
            <span className="font-medium text-(--color-rust-ink)">{doc}</span>:{' '}
            {docDetails[doc] ?? docHint(doc)}
          </li>
        ))}
      </ul>
      <p className="m-0 mt-1.5 text-[11.5px] leading-relaxed text-(--color-ink-soft)">
        Sigue en esta fase y se puede editar con normalidad: nada se frena por
        esto.
      </p>
    </section>
  )
}
