import { fmtUsd } from '@/lib/utils'
import { OFFICE_STATUS_LABEL } from '@/features/catalogo/lib/office-status'
import type { OfficeStatus } from '@/features/catalogo/types'
import type {
  WebVisibility,
  WebVisibilityNote,
} from '@/components/ui/publish-to-web/types'

/**
 * Espejo en TypeScript del `WHERE` de `web.vehiculos_china` y
 * `web.vehiculos_oficina` — las dos vistas que sirven a `anon` en
 * `elimportadordevehiculos.com`.
 *
 * Es espejo, no fuente: la vista manda. Lo que esto resuelve es la pregunta
 * que la pantalla necesita contestar **antes** de que alguien apriete
 * Publicar: «si publico esto, ¿se va a ver?, y si no, ¿por qué no?». Sin esto,
 * marcar `is_public` en una fila inactiva o con la vitrina global apagada es
 * un misterio de silencio.
 *
 * Puro: sin I/O y sin React, para poder testearlo. Si alguna de las dos
 * vistas cambia su `WHERE`, este archivo tiene que cambiar con ella — el
 * recordatorio vive en el test de al lado.
 */

/** Lo que la vista exige además de `is_public`, para los dos orígenes. */
function sharedBlockers({
  deletedAt,
  isActive,
  showcaseOn,
  showcaseLabel,
}: {
  deletedAt: string | null
  isActive: boolean
  showcaseOn: boolean
  showcaseLabel: string
}): WebVisibilityNote[] {
  const blockers: WebVisibilityNote[] = []
  // `deleted_at IS NULL` desde 20260918120000 (docs/papelera-vehiculos.md
  // §1.1). Inalcanzable desde la UI hoy —la RLS esconde la fila antes de que
  // llegue a esta pantalla—, pero el espejo que no espeja es peor que ninguno.
  if (deletedAt != null) {
    blockers.push({
      key: 'trashed',
      label:
        'Está en la papelera: la vista pública lo excluye siempre, esté publicado o no.',
    })
  }
  if (!isActive) {
    blockers.push({
      key: 'inactive',
      label:
        'Está inactivo en el catálogo interno, y la vista pública exige activo: aunque esté publicado, el sitio lo esconde.',
    })
  }
  if (!showcaseOn) {
    blockers.push({
      key: 'showcase',
      label: `La vitrina ${showcaseLabel} está apagada en Configuración → Sitio web, así que publicar acá no cambia nada visible.`,
    })
  }
  return blockers
}

function photoWarning(imageCount: number): WebVisibilityNote[] {
  return imageCount === 0
    ? [
        {
          key: 'no-photos',
          label:
            'Sin fotos: el visitante ve la ficha con el recuadro de imagen vacío.',
        },
      ]
    : []
}

function priceWarning(price: number | null): WebVisibilityNote[] {
  return price == null
    ? [
        {
          key: 'no-price',
          label: 'Sin precio: el visitante ve «Consultar precio».',
        },
      ]
    : []
}

/**
 * `web.vehiculos_china`: `is_public ∧ is_active ∧ deleted_at IS NULL ∧
 * categoria.is_active ∧ web_settings.show_china`.
 *
 * El precio que publica es `public_price_usd` — el override manual —, **no**
 * `fob_usd` ni `purchase_price_china`, que son costo de compra y no salen por
 * ninguna columna de la vista.
 */
export function chinaWebVisibility({
  isPublic,
  isActive,
  deletedAt,
  categoryActive,
  publicPriceUsd,
  imageCount,
  showcaseOn,
}: {
  isPublic: boolean
  isActive: boolean
  deletedAt: string | null
  /** `null` cuando la categoría no se resolvió (no se puede afirmar nada). */
  categoryActive: boolean | null
  publicPriceUsd: number | null
  imageCount: number
  showcaseOn: boolean
}): WebVisibility {
  const blockers = sharedBlockers({
    deletedAt,
    isActive,
    showcaseOn,
    showcaseLabel: 'de China',
  })
  if (categoryActive === false) {
    blockers.push({
      key: 'category',
      label:
        'Su categoría está inactiva, y la vista de China cruza contra la categoría: con la categoría apagada no aparece ningún vehículo suyo.',
    })
  }

  return {
    published: isPublic,
    visible: isPublic && blockers.length === 0,
    blockers,
    warnings: [...photoWarning(imageCount), ...priceWarning(publicPriceUsd)],
    publicPrice:
      publicPriceUsd != null ? fmtUsd(publicPriceUsd) : 'Consultar precio',
  }
}

/**
 * `web.vehiculos_oficina`: `is_public ∧ is_active ∧ deleted_at IS NULL ∧
 * status = 'available' ∧ web_settings.show_office`.
 *
 * Oficina no tiene `public_price_usd`: su precio público **es** `price_usd`,
 * el mismo que edita el editor de precio de la ficha. Por eso el panel de este
 * origen no ofrece override — no hay columna que escribir, y la que hay ya
 * tiene su pantalla.
 */
export function officeWebVisibility({
  isPublic,
  isActive,
  deletedAt,
  status,
  priceUsd,
  imageCount,
  showcaseOn,
}: {
  isPublic: boolean
  isActive: boolean
  deletedAt: string | null
  status: OfficeStatus
  priceUsd: number | null
  imageCount: number
  showcaseOn: boolean
}): WebVisibility {
  const blockers = sharedBlockers({
    deletedAt,
    isActive,
    showcaseOn,
    showcaseLabel: 'de Oficina',
  })
  if (status !== 'available') {
    blockers.push({
      key: 'status',
      label: `Figura como «${OFFICE_STATUS_LABEL[status]}», y la vitrina de Oficina sólo muestra disponibles: sale del sitio solo, sin que nadie lo despublique.`,
    })
  }

  return {
    published: isPublic,
    visible: isPublic && blockers.length === 0,
    blockers,
    warnings: [...photoWarning(imageCount), ...priceWarning(priceUsd)],
    publicPrice: priceUsd != null ? fmtUsd(priceUsd) : 'Consultar precio',
  }
}
