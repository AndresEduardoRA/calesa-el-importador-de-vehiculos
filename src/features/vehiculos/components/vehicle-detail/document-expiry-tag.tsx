import {
  documentExpiryStatus,
  formatExpiryDate,
} from '@/features/logistica/lib/document-expiry'

/**
 * El vencimiento de un documento, como se dice en el cajón Documentos (paso 4 de «chapería,
 * llegadas y vencimientos»): nada sin fecha; «Vence el 12/11/2026» lejos; «Vence en N d» con
 * `badge-copper` a 30 días o menos; «Vencido» con `badge-rust` cuando ya no cuenta, con la frase
 * entera —«Vencido el 02/10/2026 · no cuenta para pasar de fase»— porque el rechazo de la base no
 * dice «(vencido)» (decisión D11): lo explica la pantalla.
 *
 * Los badges siguen la regla de CLAUDE.md (pine/copper/rust); el texto suelto va con el token `-ink`.
 * La fecha de hoy es la de La Paz (`documentExpiryStatus` usa `boliviaToday()`).
 */
export function DocumentExpiryTag({
  expiresOn,
  status,
}: {
  expiresOn: string | null
  /** Sólo un aprobado deja de contar al vencer: en uno por revisar o rechazado la fecha se
   *  muestra, pero «Vencido» no agrega nada (ya no contaba). */
  status: string
}) {
  const expiry = documentExpiryStatus(expiresOn)
  if (expiry.kind === 'none') {
    return null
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
        <span className="badge badge-copper !text-[10px]">
          {expiry.daysLeft === 0
            ? 'Vence hoy'
            : `Vence en ${expiry.daysLeft} d`}
        </span>
      )}
    </span>
  )
}
