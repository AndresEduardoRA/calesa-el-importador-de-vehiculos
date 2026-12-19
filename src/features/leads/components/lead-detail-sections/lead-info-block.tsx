/** Un bloque de «Información del lead»: rótulo corto, sin tarjeta ni acordeón propios. */
export function LeadInfoBlock({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <h3 className="mb-2 text-[11px] font-semibold tracking-[0.07em] text-(--color-ink-faint) uppercase">
        {title}
      </h3>
      {children}
    </div>
  )
}
