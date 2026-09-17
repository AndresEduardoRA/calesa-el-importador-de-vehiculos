import { fmtUsd } from '@/lib/utils'
import type {
  WebVisibility,
  WebVisibilityNote,
} from '@/components/ui/publish-to-web/types'

/**
 * Espejo en TypeScript del `WHERE` de `web.vehiculos_usa`:
 *
 * ```sql
 * FROM vehicles v JOIN vehicle_states s ON s.id = v.current_state_id
 * WHERE v.is_public AND v.deleted_at IS NULL
 *   AND s.is_public_listing AND s.is_active
 *   AND (SELECT show_usa FROM web_settings WHERE id = 1)
 * ```
 *
 * Lo importante de USA, y la razón por la que esto existe: **un vehículo no se
 * publica porque su fase sea vitrina, ni porque esté marcado público. Hacen
 * falta las dos cosas**, y son dos pantallas distintas —la ficha del vehículo
 * y `/configuracion/flujos`—, así que quien marca una no ve la otra. Sin este
 * cálculo, marcar `is_public` en un vehículo cuya fase no es vitrina no
 * produce ningún efecto ni ningún mensaje.
 *
 * El `JOIN` (no `LEFT JOIN`) es lo que convierte «sin fase asignada» en
 * «invisible», y por eso `state: null` es un bloqueo y no un detalle.
 *
 * Puro: sin I/O y sin React. Si la vista cambia su `WHERE`, este archivo
 * cambia con ella — el recordatorio vive en el test de al lado.
 */
export function usaWebVisibility({
  isPublic,
  deletedAt,
  state,
  publicPriceUsd,
  imageCount,
  showcaseOn,
}: {
  isPublic: boolean
  deletedAt: string | null
  /** La fase actual ya resuelta, o `null` si el vehículo no tiene ninguna. */
  state: { name: string; isPublicListing: boolean; isActive: boolean } | null
  publicPriceUsd: number | null
  imageCount: number
  showcaseOn: boolean
}): WebVisibility {
  const blockers: WebVisibilityNote[] = []

  if (deletedAt != null) {
    blockers.push({
      key: 'deleted',
      label: 'El vehículo está borrado: la vista pública lo excluye siempre.',
    })
  }

  if (state == null) {
    blockers.push({
      key: 'no-state',
      label:
        'No tiene fase asignada, y la vista de USA cruza contra la fase actual: sin fase no aparece, esté publicado o no.',
    })
  } else if (!state.isActive) {
    blockers.push({
      key: 'state-retired',
      label: `Su fase «${state.name}» está jubilada, y la vista de USA sólo cruza contra fases activas.`,
    })
  } else if (!state.isPublicListing) {
    blockers.push({
      key: 'state-not-listing',
      label: `Su fase «${state.name}» no es vitrina. Se marca fase por fase en Configuración → El camino del vehículo; publicar el vehículo por sí solo no alcanza.`,
    })
  }

  if (!showcaseOn) {
    blockers.push({
      key: 'showcase',
      label:
        'La vitrina de USA está apagada en Configuración → Sitio web, así que publicar acá no cambia nada visible.',
    })
  }

  const warnings: WebVisibilityNote[] = []
  if (imageCount === 0) {
    warnings.push({
      key: 'no-photos',
      label:
        'Sin fotos: el visitante ve la ficha con el recuadro de imagen vacío.',
    })
  }
  if (publicPriceUsd == null) {
    warnings.push({
      key: 'no-price',
      label:
        'Sin precio público: el visitante ve «Consultar precio». El sitio sigue mostrando la compra inmediata y el valor de mercado del lote si están cargados.',
    })
  }

  return {
    published: isPublic,
    visible: isPublic && blockers.length === 0,
    blockers,
    warnings,
    publicPrice:
      publicPriceUsd != null ? fmtUsd(publicPriceUsd) : 'Consultar precio',
  }
}
