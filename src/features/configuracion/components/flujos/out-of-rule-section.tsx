import Link from 'next/link'
import { TriangleAlert } from 'lucide-react'
import {
  missingLine,
  type OutOfRuleVisibility,
  type PhaseOutOfRule,
} from '@/lib/phase-out-of-rule'
import {
  OUT_OF_RULE_CONSEQUENCE,
  outOfRuleHeadline,
  outOfRuleUnseenNote,
} from '@/features/configuracion/lib/phase-out-of-rule'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'

/**
 * «Fuera de regla» (H3, docs/auditoria-coherencia.md): quiénes están en ESTA fase sin cumplir lo que
 * ésta pide de forma bloqueante, con un enlace a la ficha de cada uno y lo que les falta. La lista
 * la calcula la base con el mismo evaluador que la RPC de cambio de fase y **sólo trae lo que quien
 * mira puede ver**: no es el conteo de «están acá ahora» (que sale de otro lector), así que puede
 * haber menos nombres acá que entidades arriba.
 *
 * No hace nada con ellos —no se los saca de la fase ni se frena a nadie—: los muestra. Sin nadie
 * fuera de regla y viendo todo lo de la fase, no se monta.
 *
 * **Cuando quien mira no ve a todos los de la fase** (`visibility`), la lista lo dice: una lista vacía
 * junto a «5 están acá» se leería como «los 5 cumplen» cuando lo que pasa es que no ve a ninguno de
 * los 5. Sin nombrarlos ni contarlos más allá de lo que «están acá» ya cuenta (`present`). Con esa
 * nota el bloque se monta aunque no haya a quién nombrar.
 */
export function OutOfRuleSection({
  kind,
  outOfRule,
  visibility = 'all',
  present = 0,
}: {
  kind: FlowKind
  outOfRule: PhaseOutOfRule | null | undefined
  /** Cuánto de la fase ve quien mira (`all` por defecto: sin nota). */
  visibility?: OutOfRuleVisibility
  /** Cuántos hay en la fase —el número de «están acá»—: lo único que la nota puede repetir. */
  present?: number
}) {
  const unseen = outOfRuleUnseenNote(kind, visibility, present)
  const total = outOfRule?.total ?? 0
  if (total <= 0 && !unseen) {
    return null
  }
  if (!outOfRule || total <= 0) {
    return (
      <section
        aria-label="Fuera de regla"
        data-testid="out-of-rule"
        className="border-t border-(--color-line) px-4 py-3.5"
      >
        <div className="mb-1.5 flex items-center gap-2">
          <TriangleAlert
            size={13}
            className="flex-none text-(--color-ink-faint)"
            aria-hidden
          />
          <h3 className="m-0 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
            Fuera de regla
          </h3>
        </div>
        <p
          data-testid="out-of-rule-unseen"
          className="m-0 text-[11.5px] leading-relaxed text-(--color-ink-soft)"
        >
          {unseen}
        </p>
      </section>
    )
  }
  const hidden = outOfRule.total - outOfRule.items.length
  return (
    <section
      aria-label="Fuera de regla"
      data-testid="out-of-rule"
      className="border-t border-(--color-line) px-4 py-3.5"
    >
      <div className="mb-1.5 flex items-center gap-2">
        <TriangleAlert
          size={13}
          className="flex-none text-(--color-rust-ink)"
          aria-hidden
        />
        <h3 className="m-0 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Fuera de regla
        </h3>
        <span className="flex-1" />
        <span className="badge badge-rust flex-none !text-[10px]">
          {outOfRuleHeadline(kind, outOfRule.total)}
        </span>
      </div>
      <p className="m-0 mb-2 text-[11.5px] leading-relaxed text-(--color-ink-soft)">
        Están en esta fase sin cumplir lo que ésta pide de forma bloqueante.{' '}
        {OUT_OF_RULE_CONSEQUENCE}
      </p>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {outOfRule.items.map((e) => (
          <li
            key={e.id}
            className="rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-2.5 py-1.5 text-[12px] leading-snug"
          >
            <Link
              href={e.href}
              className="font-medium text-(--color-copper-ink) hover:underline"
            >
              {e.name}
            </Link>
            <span className="block text-(--color-ink-soft)">
              Falta: {missingLine(e)}
            </span>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <p className="m-0 mt-1.5 text-[11.5px] text-(--color-ink-faint)">
          y {hidden} más
        </p>
      )}
      {unseen && (
        <p
          data-testid="out-of-rule-unseen"
          className="m-0 mt-1.5 text-[11.5px] leading-relaxed text-(--color-ink-soft)"
        >
          {unseen}
        </p>
      )}
    </section>
  )
}
