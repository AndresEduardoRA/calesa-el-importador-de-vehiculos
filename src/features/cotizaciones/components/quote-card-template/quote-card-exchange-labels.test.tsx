import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { USA_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/usa'
import { QuoteCard } from './quote-card'

describe('QuoteCard — nombres de tipos de dólar en render', () => {
  it('reemplaza el texto fijo de una plantilla ya publicada por el nombre vigente', () => {
    const html = renderToStaticMarkup(
      QuoteCard({
        definition: USA_CARD_TEMPLATE_V1,
        context: {
          auction: 1,
          exchange_label_official: 'Oficial',
          exchange_label_blue: 'Libre',
          exchange_label_unified: 'Unificado',
        },
      }),
    )

    // La seed sigue teniendo "Paralelo": la tarjeta no se vuelve a publicar
    // para cambiar copy. Esto cubre la reexportación de una cotización vieja.
    expect(html).toContain('Libre')
    expect(html).not.toContain('>Paralelo<')
  })
})
