import { describe, expect, it } from 'vitest'
import { renderArticleMarkdown } from './web-articles-markdown'

// Mismos casos que elimportador-web/src/shared/markdown.test.ts — la vista
// previa del CRM tiene que comportarse igual que el render real del sitio.
describe('renderArticleMarkdown', () => {
  it('convierte sintaxis básica a HTML', () => {
    const html = renderArticleMarkdown(
      '# Título\n\nUn párrafo con **negrita** y [un link](https://example.com).\n\n- uno\n- dos',
    )
    expect(html).toContain('<h1>Título</h1>')
    expect(html).toContain('<strong>negrita</strong>')
    expect(html).toContain('<a href="https://example.com">un link</a>')
    expect(html).toContain('<li>uno</li>')
  })

  it('escapa una etiqueta script cruda en vez de dejarla ejecutable', () => {
    const html = renderArticleMarkdown(
      'texto normal <script>alert(1)</script> más texto',
    )
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('vacía el destino de un enlace javascript:', () => {
    const html = renderArticleMarkdown('[click](javascript:alert(1))')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('href=""')
  })

  it('escapa un bloque HTML crudo con manejador de evento', () => {
    const html = renderArticleMarkdown('<div onclick="alert(1)">hola</div>')
    expect(html).not.toContain('<div')
    expect(html).toContain('&lt;div onclick=&quot;alert(1)&quot;&gt;')
  })

  it('escapa una imagen con un manejador onerror en vez de dejarla ejecutable', () => {
    const html = renderArticleMarkdown('<img src="x" onerror="alert(1)">')
    expect(html).not.toContain('<img')
    expect(html).toContain(
      '&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt;',
    )
  })

  it('escapa un iframe crudo en vez de dejarlo incrustado', () => {
    const html = renderArticleMarkdown(
      '<iframe src="https://evil.example/"></iframe>',
    )
    expect(html).not.toContain('<iframe')
    expect(html).toContain('&lt;iframe')
  })

  it('no convierte una tabla en sintaxis GFM: es CommonMark puro, sin esa extensión', () => {
    const html = renderArticleMarkdown('| a | b |\n| --- | --- |\n| 1 | 2 |')
    expect(html).not.toContain('<table>')
  })
})
