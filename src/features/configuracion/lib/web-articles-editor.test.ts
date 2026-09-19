import { describe, expect, it } from 'vitest'
import {
  SITE_TITLE_SUFFIX,
  publicationStatus,
  seoLengthTone,
  serpDescription,
  serpTitle,
} from './web-articles-editor'

describe('publicationStatus', () => {
  it('nueva: la fila todavía no existe (alta)', () => {
    expect(publicationStatus(null)).toBe('nueva')
  })

  it('borrador: nunca se publicó', () => {
    expect(publicationStatus({ is_published: false, published_at: null })).toBe(
      'borrador',
    )
  })

  it('despublicada: se publicó y se bajó — published_at es pegajoso', () => {
    expect(
      publicationStatus({
        is_published: false,
        published_at: '2026-09-01T00:00:00Z',
      }),
    ).toBe('despublicada')
  })

  it('publicada', () => {
    expect(
      publicationStatus({
        is_published: true,
        published_at: '2026-09-01T00:00:00Z',
      }),
    ).toBe('publicada')
  })
})

// Espeja `elimportador-web/src/app/guias/[slug]/page.tsx:34` (`title:
// guia.seoTitulo ?? guia.titulo`) dentro de la plantilla de
// `elimportador-web/src/app/layout.tsx:32`.
describe('serpTitle', () => {
  it('usa el título SEO cuando está, como page.tsx:34', () => {
    expect(serpTitle('Título de la guía', 'Título SEO')).toBe(
      `Título SEO${SITE_TITLE_SUFFIX}`,
    )
  })

  it('cae al título de la guía cuando el SEO está vacío', () => {
    expect(serpTitle('Título de la guía', '')).toBe(
      `Título de la guía${SITE_TITLE_SUFFIX}`,
    )
  })

  it('el sufijo es el de layout.tsx:32', () => {
    expect(SITE_TITLE_SUFFIX).toBe(' · El Importador de vehículos')
  })
})

// Espeja `page.tsx:35` (`description: guia.seoDescripcion ?? guia.resumen`).
describe('serpDescription', () => {
  it('usa la descripción SEO cuando está, como page.tsx:35', () => {
    expect(serpDescription('bajada', 'descripción seo')).toBe('descripción seo')
  })

  it('cae a la bajada cuando la descripción SEO está vacía', () => {
    expect(serpDescription('bajada', '')).toBe('bajada')
  })

  it('null cuando faltan las dos: el sitio no emite descripción', () => {
    expect(serpDescription('', '')).toBeNull()
  })

  it('corta a 155 caracteres más una elipsis', () => {
    const long = 'a'.repeat(200)
    expect(serpDescription('', long)).toBe(`${'a'.repeat(155)}…`)
  })
})

describe('seoLengthTone', () => {
  it('default por debajo del 85% del máximo', () => {
    expect(seoLengthTone(10, 60)).toBe('default')
  })

  it('warning desde el 85% del máximo', () => {
    expect(seoLengthTone(51, 60)).toBe('warning')
  })

  it('danger al pasarse del máximo', () => {
    expect(seoLengthTone(61, 60)).toBe('danger')
  })
})
