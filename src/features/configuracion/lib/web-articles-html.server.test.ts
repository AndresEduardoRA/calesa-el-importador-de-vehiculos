import { describe, expect, it } from 'vitest'
import {
  ARTICLE_BODY_ALLOWED_TAGS,
  sanitizeArticleHtml,
} from './web-articles-html.server'

describe('ARTICLE_BODY_ALLOWED_TAGS', () => {
  it('está fijada contra una lista literal — ampliarla es un diff visible en revisión', () => {
    expect([...ARTICLE_BODY_ALLOWED_TAGS]).toEqual([
      'p',
      'br',
      'strong',
      'h2',
      'h3',
      'blockquote',
      'ul',
      'ol',
      'li',
      'a',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
    ])
  })
})

describe('sanitizeArticleHtml', () => {
  it('conserva las etiquetas del allowlist tal cual', () => {
    const html =
      '<h2>Título</h2><p>Un párrafo con <strong>negrita</strong>.</p>' +
      '<blockquote>Una cita</blockquote>' +
      '<ul><li>Uno</li><li>Dos</li></ul>' +
      '<ol><li>Uno</li></ol>' +
      '<table><thead><tr><th>Col</th></tr></thead><tbody><tr><td>Valor</td></tr></tbody></table>'
    const result = sanitizeArticleHtml(html)
    expect(result.html).toBe(html)
  })

  it('descarta h1: el título de la página lo pone CabeceraGuia, no el cuerpo', () => {
    const result = sanitizeArticleHtml('<h1>Duplicado</h1><p>Texto</p>')
    expect(result.html).toBe('Duplicado<p>Texto</p>')
  })

  it('descarta img: las imágenes intercaladas no están implementadas todavía', () => {
    const result = sanitizeArticleHtml(
      '<p>Antes</p><img src="https://evil.example/x.png"><p>Después</p>',
    )
    expect(result.html).toBe('<p>Antes</p><p>Después</p>')
  })

  it('descarta script y su contenido (disallowedTagsMode: discard)', () => {
    const result = sanitizeArticleHtml('<p>Texto</p><script>alert(1)</script>')
    expect(result.html).toBe('<p>Texto</p>')
  })

  it('descarta atributos on* y un href javascript: entero', () => {
    const result = sanitizeArticleHtml(
      '<p onclick="alert(1)">Texto</p><a href="javascript:alert(1)">Click</a>',
    )
    expect(result.html).toBe(
      '<p>Texto</p><a target="_blank" rel="noopener noreferrer">Click</a>',
    )
  })

  it('agrega target=_blank y rel=noopener noreferrer a los enlaces', () => {
    const result = sanitizeArticleHtml('<a href="https://ejemplo.com">ir</a>')
    expect(result.html).toBe(
      '<a href="https://ejemplo.com" target="_blank" rel="noopener noreferrer">ir</a>',
    )
  })

  it('nunca deja class ni style, aunque la etiqueta esté permitida', () => {
    const result = sanitizeArticleHtml(
      '<p class="foo" style="color:red">Texto</p><table class="bar"><tr><td style="width:1px">x</td></tr></table>',
    )
    expect(result.html).not.toContain('class=')
    expect(result.html).not.toContain('style=')
  })

  it('pegado sucio de Word/Google Docs: spans, font, mso-*, divs y clases no sobreviven', () => {
    const dirty =
      '<div class="WordSection1">' +
      '<p class="MsoNormal" style="margin:0cm;font-size:11pt">' +
      '<span style="font-family:Calibri;mso-fareast-language:ES">Hola </span>' +
      '<font face="Arial" color="#ff0000">mundo</font>' +
      '<o:p></o:p>' +
      '</p>' +
      '</div>'
    const result = sanitizeArticleHtml(dirty)
    expect(result.html).not.toContain('<div')
    expect(result.html).not.toContain('<span')
    expect(result.html).not.toContain('<font')
    expect(result.html).not.toContain('<o:p')
    expect(result.html).not.toContain('style=')
    expect(result.html).not.toContain('class=')
    expect(result.text).toBe('Hola mundo')
  })

  it('descarta colspan/rowspan en celdas: el editor no ofrece combinar celdas', () => {
    const result = sanitizeArticleHtml(
      '<table><tr><td colspan="2" rowspan="3">x</td></tr></table>',
    )
    expect(result.html).toBe('<table><tr><td>x</td></tr></table>')
  })

  it('el documento vacío de Tiptap (<p></p>) da texto vacío', () => {
    const result = sanitizeArticleHtml('<p></p>')
    expect(result.text).toBe('')
  })

  it('una cadena vacía también da texto vacío', () => {
    expect(sanitizeArticleHtml('').text).toBe('')
  })

  it('el texto separa bloques con espacio, no los pega', () => {
    const result = sanitizeArticleHtml(
      '<h2>Título</h2><p>Primero</p><p>Segundo</p>',
    )
    expect(result.text).toBe('Título Primero Segundo')
  })

  it('el texto de una tabla separa celdas y filas', () => {
    const result = sanitizeArticleHtml(
      '<table><tr><td>A</td><td>B</td></tr><tr><td>C</td></tr></table>',
    )
    expect(result.text).toBe('A B C')
  })

  it('el texto desescapa entidades HTML', () => {
    const result = sanitizeArticleHtml('<p>Uno &amp; dos &lt;tres&gt;</p>')
    expect(result.text).toBe('Uno & dos <tres>')
  })

  it('un <br> dentro de un párrafo separa las líneas en el texto', () => {
    const result = sanitizeArticleHtml('<p>Uno<br>Dos</p>')
    expect(result.text).toBe('Uno Dos')
  })
})
