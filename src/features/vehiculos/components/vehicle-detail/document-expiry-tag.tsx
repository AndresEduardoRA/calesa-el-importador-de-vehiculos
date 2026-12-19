import {
  documentExpiryStatus,
  formatExpiryDate,
  warnWindowDays,
  type DocumentTypeExpiry,
} from '@/features/logistica/lib/document-expiry'

/**
 * El vencimiento de un documento, como se dice en el cajón Documentos (pasos 4 y 5 de «chapería,
 * llegadas y vencimientos»): nada sin fecha; «Vence el 12/11/2026» lejos; «Vence en N d» con
 * `badge-copper` dentro de la ventana de aviso; «Vencido» con `badge-rust` cuando ya no cuenta, con la
 * frase entera —«Vencido el 02/10/2026 · no cuenta para pasar de fase»— porque el rechazo de la base no
 * dice «(vencido)» (decisión D11): lo explica la pantalla.
 *
 * Paso 5: la ventana de «Vence en N d» es la del TIPO (`expiry_warn_days`; sin días, sólo el día que
 * vence) y no los 30 días fijos del paso 4, que quedan para una fecha cargada en un tipo que no vence.
 * Un aprobado de un tipo que vence y sin fecha —de antes de que el tipo pasara a vencer— sigue
 * contando (D10) y dice «Vencimiento sin cargar», sin badge rojo.
 *
 * Los badges siguen la regla de .claude/rules/ui.md (pine/copper/rust); el texto suelto va con el token `-ink`.
 * La fecha de hoy es la de La Paz (`documentExpiryStatus` usa `boliviaToday()`).
 */
export function DocumentExpiryTag({
  expiresOn,
  status,
  typeExpiry = null,
}: {
  expiresOn: string | null
  /** Sólo un aprobado deja de contar al vencer: en uno por revisar o rechazado la fecha se
   *  muestra, pero «Vencido» no agrega nada (ya no contaba). */
  status: string
  /** El catálogo del tipo (paso 5). `null` = el tipo no vence. */
  typeExpiry?: DocumentTypeExpiry | null
}) {
  const expiry = documentExpiryStatus(
    expiresOn,
    undefined,
    warnWindowDays(typeExpiry),
  )
  if (expiry.kind === 'none') {
    return typeExpiry && status === 'approved' ? (
      <span className="text-[11px] text-(--color-ink-faint)">
        Vencimiento sin cargar
      </span>
    ) : null
  }
  const date = formatExpiryDate(expiry.expiresOn)
  if (expiry.kind === 'expired') {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <span className="badge badge-rust !text-[10px]">Vencido</span>
        <span
          className={
            status === 'approved'
              ? 'text-[11px] text-(--color-rust-ink)'
              : 'text-[11px] text-(--color-ink-faint)'
          }
        >
          {status === 'approved'
            ? `Vencido el ${date} · no cuenta para pasar de fase`
            : `Venció el ${date}`}
        </span>
      </span>
    )
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-(--color-ink-faint)">
        Vence el {date}
      </span>
      {expiry.kind === 'soon' && (
        <span className="badge badge-copper !text-[10px] whitespace-nowrap">
          {expiry.daysLeft === 0
            ? 'Vence hoy'
            : `Vence en ${expiry.daysLeft} d`}
        </span>
      )}
    </span>
  )
}
