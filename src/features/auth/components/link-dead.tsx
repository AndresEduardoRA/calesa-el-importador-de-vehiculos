import { MailX } from 'lucide-react'

/**
 * «Este enlace ya no sirve»: el enlace del correo venció, ya se usó (o la invitación se retiró). La pantalla de la invitación y
 * la de restablecer la contraseña dicen lo mismo y sólo cambian el mensaje y lo que se ofrece después (`cta`).
 * Es un `<a>`, no un `<button>`: es navegación.
 */
export function LinkDead({
  testId,
  message,
  cta,
}: {
  testId: string
  message: string
  cta: { href: string; label: string; primary: boolean }
}) {
  return (
    <div className="space-y-4 text-center" data-testid={testId}>
      <MailX className="mx-auto text-(--color-rust-ink)" size={36} />
      <h2 className="text-lg font-bold">Este enlace ya no sirve</h2>
      <p className="text-sm text-(--color-ink-soft)">{message}</p>
      <a
        href={cta.href}
        className={cta.primary ? 'btn btn-copper' : 'btn btn-ghost btn-sm'}
      >
        {cta.label}
      </a>
    </div>
  )
}
