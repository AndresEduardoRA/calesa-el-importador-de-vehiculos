import {
  waitLiftSentence,
  type TrashWaitLift,
} from '@/features/vehiculos/lib/trash'

/**
 * H10: las esperas de Repuestos que se apagan si este vehículo USA va a la papelera
 * (docs/flujos-por-origen.md §3.3). Es un aviso, no un bloqueo ni otra casilla: la de
 * reconocer advertencias que ya existe cuando hay `warnings` lo cubre (un vehículo con
 * repuestos en curso siempre trae `repuestos_en_curso`). Presentacional.
 */
export function TrashWaitLiftNotice({ lifts }: { lifts: TrashWaitLift[] }) {
  return (
    <div
      data-testid="trash-wait-lift"
      className="space-y-1 rounded-md border border-copper/30 bg-copper/5 p-3 text-(--color-copper-ink)"
    >
      <p className="font-medium">
        Sus repuestos dejan de esperar a este vehículo
      </p>
      <ul className="list-disc space-y-0.5 pl-5">
        {lifts.map((lift) => (
          <li key={`${lift.stateName}|${lift.waitStateName}`}>
            {waitLiftSentence(lift)}
          </li>
        ))}
      </ul>
    </div>
  )
}
