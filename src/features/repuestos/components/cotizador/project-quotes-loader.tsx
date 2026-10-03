import { listProjectQuotes } from '../../queries/part-quotes'
import { ProjectQuotesSection } from './project-quotes-section'

/**
 * Lee las cotizaciones de **un** proyecto y dibuja su sección. Es un Server Component
 * asíncrono pensado para ir **dentro de un `<Suspense>`**: la hoja de repuestos no espera
 * a las cotizaciones (dos lecturas más); llegan después, por streaming.
 */
export async function ProjectQuotesLoader({
  projectId,
  canQuote,
  projectClosed,
}: {
  projectId: string
  canQuote: boolean
  projectClosed: boolean
}) {
  const data = await listProjectQuotes(projectId)
  return (
    <ProjectQuotesSection
      projectId={projectId}
      data={data}
      canQuote={canQuote}
      projectClosed={projectClosed}
    />
  )
}
