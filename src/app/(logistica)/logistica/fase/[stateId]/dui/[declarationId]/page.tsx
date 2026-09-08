import { permanentRedirect } from 'next/navigation'

/**
 * Hoja de nivel 3 (fase × declaración), retirada en G11 (§A.1). Espejo exacto
 * de la hoja de embarque: la reemplaza la **página de la declaración** que
 * construyó G8, y la fase de la ruta se pierde por el mismo motivo.
 */
export default async function FaseDuiRedirectPage({
  params,
}: {
  params: Promise<{ stateId: string; declarationId: string }>
}) {
  const { declarationId } = await params
  permanentRedirect(`/logistica/declaraciones/${declarationId}`)
}
