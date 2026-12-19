---
paths:
  - 'src/components/**'
  - 'src/features/**/components/**'
  - 'src/app/**/*.tsx'
  - 'src/app/globals.css'
  - 'src/hooks/**'
---

# Interfaz

## Color

- **Un badge con color usa `badge badge-pine` / `badge-copper` / `badge-rust`** (`globals.css`), no las variables del tema a mano: las
  clases ya resuelven el modo oscuro. Verde = positivo o cerrado bien · azul = informativo · rojo = negativo o alerta; el estado por
  defecto va **sin** color.
- **Alcance:** enums chicos (hasta 3-4 valores + default) que mapean limpio a ese semántico y se pintan como píldora. Un enum con más
  estados, u otro tratamiento (relleno de fondo), sigue con `style` inline sobre las variables del tema: son dos sistemas a propósito
  (`shipment-card.tsx` y `customs-card.tsx`).
- **Un hue del tema como color de TEXTO va con su token `-ink`** (`--color-pine-ink`, `--color-copper-ink`, `--color-rust-ink`),
  también en `style` inline: los hues base no conmutan con el tema y como texto caen por debajo de 4.5:1 sobre fondo oscuro. El hue
  base manda en rellenos, puntos de color y bordes decorativos.
- **Una regla `.dark .foo` le gana a `.foo-variante`** por especificidad: un variante de un componente con override en `.dark` se
  califica con dos clases (`.badge.badge-pine`).

## Componentes

- **Un componente por archivo.** Los grupos usan una subcarpeta con `index.ts` de barrel.
- Componentes grandes con estado: «padre dueño del estado + hijos de presentación» (`share/ShareModal`,
  `oportunidades/pipeline-config`). **Criterio de split = responsabilidad, no tamaño:** un archivo grande y cohesivo se deja intacto.
- UI compartida por 2+ features va a `src/components/` (`ui/` genérico, `layout/` el chrome de la app); de una sola, dentro de su
  feature.
- **XCell** (`ui/x-cell.tsx`, la celda numérica editable de los cotizadores y de la hoja de repuestos): núcleo sin features, cada
  feature le pone su ⚙. Su rótulo nunca pisa el monto, el chip de % ni el ⚙: en reposo se recorta con «…» a lo que cabe
  (`--xcell-label-max`, medido en el navegador) y el texto completo queda en el `title` del botón (`e2e/xcell-solape.spec.ts`).
- `ui/publish-to-web/` (panel y badge de vitrina) es presentacional: cada feature calcula su `WebVisibility` en su
  `lib/web-visibility.ts`, que espeja el `WHERE` de SU vista de `web`.

## Filtros en la URL

`ui/filters/` (`FilterShell`: sidebar plegable en desktop + bottom-sheet en mobile, chips, accordions) es el panel de los listados
grandes. Su estado vive en la URL con **nuqs** (`useQueryStates` + `shallow: false`, obligatorio para que los Server Components vuelvan
a consultar); `useFilterMemory` recuerda la última selección por página en `sessionStorage` (un enlace con filtros siempre gana).
**No usar zustand para esto.** `ui/filter-bar.tsx` es la barra compacta de un valor por param (actividad, logística, drawer de lead):
son dos componentes distintos a propósito.

## Volver al contexto anterior (`returnTo`)

El punto de entrada al cotizador anota su propia URL en `?returnTo=` y quien guarda la respeta.

- `@/lib/return-to`: `sanitizeReturnTo()` (sólo rutas internas: filtra `https://`, `//host` y `/\host`; es el único punto de lectura
  del param) y `withReturnTo(href, returnTo)`.
- `@/hooks/use-return-to`: `useReturnTo()` en quien guarda; `useCurrentReturnTo()` en quien enlaza. Como tab, drawer y filtros viven en
  la query, volver a esa URL restaura la pantalla.
- Quien guarda usa siempre `returnTo ?? <destino de siempre>`.
- **No se usa `router.back()`**: los wizards hacen `router.replace()` y el historial apunta a un estado intermedio del propio wizard.
- Excepción: al crear una cotización USA con adjuntos que fallaron, el destino de adjuntos **gana** sobre `returnTo`.

## Tipos

`exactOptionalPropertyTypes` está activo: `{ x?: T }` no acepta `x: undefined` explícito (usar `...(v ? { x: v } : {})`).
