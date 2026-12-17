import { describe, expect, it } from 'vitest'
import { leerCapturas, MAX_BYTES, subir, tabla } from './capturas.mjs'

// capturas.mjs: los nombres que acepta, la tabla del PR y las llamadas a la API de git de GitHub (con un `gh` falso).

const COMPLETAS = [
  'antes-leads-1280.png',
  'antes-leads-390.png',
  'despues-leads-1280.png',
  'despues-leads-390.png',
  'despues-dealer-nuevo-1280.png',
  'despues-dealer-nuevo-390.png',
]

describe('leerCapturas', () => {
  it('acepta el antes y el después en los dos anchos, y una pantalla nueva sin antes', () => {
    const { capturas, errores } = leerCapturas(COMPLETAS)
    expect(errores).toEqual([])
    expect(capturas).toHaveLength(6)
    expect(capturas[0]).toEqual({
      archivo: 'antes-leads-1280.png',
      momento: 'antes',
      pantalla: 'leads',
      ancho: '1280',
    })
  })

  it('rechaza otro nombre, otro ancho, un después que falta y una carpeta vacía', () => {
    expect(
      leerCapturas(['captura.png', 'despues-leads-1024.png']).errores,
    ).toEqual([
      '«captura.png» no es <antes|despues>-<pantalla>-<1280|390>.png',
      '«despues-leads-1024.png» no es <antes|despues>-<pantalla>-<1280|390>.png',
    ])
    expect(
      leerCapturas(['antes-leads-1280.png', 'despues-leads-1280.png']).errores,
    ).toEqual(['a «leads» le falta despues-leads-390.png'])
    expect(leerCapturas([]).errores).toEqual(['la carpeta no tiene capturas'])
  })
})

describe('tabla', () => {
  it('una fila por pantalla y ancho; sin antes, «nueva»', () => {
    const t = tabla(leerCapturas(COMPLETAS).capturas, 'https://x/sha')
    const filas = t.split('\n')
    expect(filas[0]).toBe('| Pantalla | Ancho | Antes | Después |')
    expect(filas).toHaveLength(6)
    expect(filas[2]).toBe(
      '| `dealer-nuevo` | 1280 px | nueva | <img src="https://x/sha/despues-dealer-nuevo-1280.png" width="400"> |',
    )
    expect(filas[5]).toContain(
      '<img src="https://x/sha/antes-leads-390.png" width="195">',
    )
  })
})

describe('subir', () => {
  const ghFalso = (existe: boolean) => {
    const llamadas: { ruta: string; metodo: string; cuerpo: unknown }[] = []
    let blob = 0
    const gh = (ruta: string, metodo = 'GET', cuerpo?: unknown) => {
      llamadas.push({ ruta, metodo, cuerpo })
      if (ruta === 'repos/{owner}/{repo}') {
        return { full_name: 'cuenta/repo' }
      }
      if (ruta.endsWith('/git/ref/heads/capturas/T7')) {
        if (!existe) {
          throw new Error('404')
        }
        return { object: { sha: 'padre' } }
      }
      if (ruta.endsWith('/git/blobs')) {
        return { sha: `blob${String(++blob)}` }
      }
      if (ruta.endsWith('/git/commits/padre')) {
        return { tree: { sha: 'arbol-viejo' } }
      }
      if (ruta.endsWith('/git/trees')) {
        return { sha: 'arbol' }
      }
      if (ruta.endsWith('/git/commits')) {
        return { sha: 'commit' }
      }
      return {}
    }
    return { gh, llamadas }
  }
  const deps = (gh: ReturnType<typeof ghFalso>['gh']) => ({
    gh,
    listar: () => [
      'antes-leads-1280.png',
      'despues-leads-1280.png',
      'despues-leads-390.png',
    ],
    leer: () => Buffer.from('png'),
    tam: () => 10,
  })

  it('la primera vez: un commit sin padres y la rama nueva; enlaza por el sha del commit', () => {
    const { gh, llamadas } = ghFalso(false)
    const t = subir('T7', '/c', deps(gh))
    expect(llamadas.filter((l) => l.ruta.endsWith('/git/blobs'))).toHaveLength(
      3,
    )
    expect(
      llamadas.find((l) => l.ruta.endsWith('/git/trees'))?.cuerpo,
    ).not.toHaveProperty('base_tree')
    expect(
      llamadas.find((l) => l.ruta === 'repos/cuenta/repo/git/commits')?.cuerpo,
    ).toEqual({
      message: 'capturas de T7',
      tree: 'arbol',
      parents: [],
    })
    expect(llamadas.at(-1)).toEqual({
      ruta: 'repos/cuenta/repo/git/refs',
      metodo: 'POST',
      cuerpo: { ref: 'refs/heads/capturas/T7', sha: 'commit' },
    })
    expect(t).toContain(
      'https://raw.githubusercontent.com/cuenta/repo/commit/despues-leads-390.png',
    )
  })

  it('si la rama ya existe, suma un commit encima y la avanza sin forzar', () => {
    const { gh, llamadas } = ghFalso(true)
    subir('T7', '/c', deps(gh))
    expect(
      llamadas.find((l) => l.ruta.endsWith('/git/trees'))?.cuerpo,
    ).toMatchObject({
      base_tree: 'arbol-viejo',
    })
    expect(llamadas.at(-1)).toEqual({
      ruta: 'repos/cuenta/repo/git/refs/heads/capturas/T7',
      metodo: 'PATCH',
      cuerpo: { sha: 'commit', force: false },
    })
  })

  it('no llama a GitHub con un id malo, un nombre malo o una imagen enorme', () => {
    const { gh, llamadas } = ghFalso(false)
    expect(() => subir('7', '/c', deps(gh))).toThrow('el id va como T<n>')
    expect(() =>
      subir('T7', '/c', { ...deps(gh), listar: () => ['x.png'] }),
    ).toThrow('no es')
    expect(() =>
      subir('T7', '/c', { ...deps(gh), tam: () => MAX_BYTES + 1 }),
    ).toThrow('pesa más de 5 MB')
    expect(llamadas).toEqual([])
  })
})
