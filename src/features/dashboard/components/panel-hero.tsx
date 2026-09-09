/**
 * Titular + bajada del panel de inicio, arriba de todo. No es el saludo —ese
 * vive en el topbar (`ExchangeRateWidget`/`UpdateBanner`), acompaña a todas
 * las rutas y no se duplica acá— es una lectura de una línea del estado
 * actual, distinta por perspectiva (`buildAdminHeadline`/`buildOwnerHeadline`).
 */
export function PanelHero({
  titular,
  bajada,
  cta,
}: {
  titular: string
  bajada: string
  cta?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-5">
      <div className="max-w-2xl">
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-pretty">
          {titular}
        </h1>
        {bajada && (
          <p className="mt-2.5 text-sm text-(--color-ink-soft) text-pretty">
            {bajada}
          </p>
        )}
      </div>
      {cta}
    </div>
  )
}
