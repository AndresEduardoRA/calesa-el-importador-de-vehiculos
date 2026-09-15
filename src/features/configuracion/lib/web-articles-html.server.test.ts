import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ARTICLE_BODY_ALLOWED_TAGS,
  sanitizeArticleHtml,
} from './web-articles-html.server'

const OWN_BUCKET_URL =
  'https://proyecto.supabase.co/storage/v1/object/public/web-articles/abc123.webp'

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
      'img',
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
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://proyecto.supabase.co')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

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

  it('conserva un <img> del propio bucket y le agrega loading/decoding', () => {
    const result = sanitizeArticleHtml(
      `<p>Antes</p><img src="${OWN_BUCKET_URL}" alt="Un auto" width="800" height="450"><p>Después</p>`,
    )
    expect(result.html).toContain(`src="${OWN_BUCKET_URL}"`)
    expect(result.html).toContain('alt="Un auto"')
    expect(result.html).toContain('width="800"')
    expect(result.html).toContain('height="450"')
    expect(result.html).toContain('loading="lazy"')
    expect(result.html).toContain('decoding="async"')
  })

  it('descarta un <img> de un dominio ajeno: no basta con que la URL contenga el path del bucket', () => {
    const result = sanitizeArticleHtml(
      '<p>Antes</p>' +
        '<img src="https://evil.example/x?y=/storage/v1/object/public/web-articles/abc123.webp">' +
        '<p>Después</p>',
    )
    expect(result.html).toBe('<p>Antes</p><p>Después</p>')
  })

  it('descarta un <img src="data:..."> que se haya colado sin pasar por la subida diferida', () => {
    const result = sanitizeArticleHtml(
      '<p>Antes</p><img src="data:image/png;base64,aGVsbG8="><p>Después</p>',
    )
    expect(result.html).toBe('<p>Antes</p><p>Después</p>')
  })

  it('descarta un <img> sin src', () => {
    const result = sanitizeArticleHtml(
      '<p>Antes</p><img alt="roto"><p>Después</p>',
    )
    expect(result.html).toBe('<p>Antes</p><p>Después</p>')
  })

  it('imagePaths trae el path de cada <img> del propio bucket que sobrevivió, sin duplicados', () => {
    const otherUrl =
      'https://proyecto.supabase.co/storage/v1/object/public/web-articles/def456.jpg'
    const result = sanitizeArticleHtml(
      `<img src="${OWN_BUCKET_URL}">` +
        `<img src="${OWN_BUCKET_URL}">` +
        `<img src="${otherUrl}">` +
        '<img src="https://evil.example/z.png">',
    )
    expect(result.imagePaths).toEqual(['abc123.webp', 'def456.jpg'])
  })

  it('imagePaths es vacío cuando no hay imágenes propias', () => {
    expect(sanitizeArticleHtml('<p>Texto</p>').imagePaths).toEqual([])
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
