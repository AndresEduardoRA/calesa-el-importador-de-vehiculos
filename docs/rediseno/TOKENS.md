# Mapeo hex → token de los mockups del rediseño

Cubre el 100% de los hexes usados en los cuatro mockups
(`chat.dc.html`, `dashboard.dc.html`, `finanzas.dc.html`, `logistica.dc.html`;
`dashboard-actual.dc.html` queda afuera, es la referencia del estado
**actual**, no un mockup del rediseño). 57 hexes únicos, ~1620 usos.

**Desde 2026-09-18** esta tabla también cubre la zona oscura del editor de
guías (`Guias.dc.html`) — ver la sección [«Guías»](#guías-zona-oscura-del-editor)
más abajo.

- **Uso**: cuántas veces aparece el hex (literal, ya normalizado a 6 dígitos)
  en los cuatro archivos.
- **Nota "exacto"**: el hex ya es, dígito por dígito, el valor oscuro (o base)
  de ese token — no hubo que decidir nada.
- **Nota "nuevo"**: token agregado a `globals.css` en este cambio.
- **Nota "N/A"**: no es un color de UI — ver [Colores excluidos](#colores-excluidos-no-son-tokens-de-ui)
  al final.
- El resto son colisiones cercanas que se colapsaron al token existente más
  próximo (medido en distancia RGB euclidiana contra los valores **oscuros**
  de `globals.css`, porque los cuatro mockups son solo dark). El razonamiento
  caso por caso de los que no eran obvios está en la sección de abajo; los
  números de contraste de los tres puntos que pedía la tarea están en
  `docs/DECISIONES.md#2026-09-08`.

| Hex       | Token                       | Mockups                        | Usos | Nota                        |
| --------- | --------------------------- | ------------------------------ | ---- | --------------------------- |
| `#0891b2` | —                           | logistica                      | 1    | N/A                         |
| `#12161d` | `--color-paper-dim`         | chat, logistica                | 2    | dist. 3.5                   |
| `#12b76a` | `--viz-status-good` (dark)  | dashboard, finanzas, logistica | 26   | exacto                      |
| `#151922` | `--color-paper`             | todos                          | 35   | exacto                      |
| `#151d2b` | `--color-paper-soft`        | chat                           | 1    | dist. 6.7                   |
| `#171c26` | `--color-paper`             | chat                           | 2    | dist. 5.4                   |
| `#1a2231` | `--color-paper-soft`        | dashboard, finanzas            | 2    | dist. 6.4                   |
| `#1b202b` | `--color-paper-soft`        | todos                          | 27   | exacto                      |
| `#1b2231` | `--color-paper-soft`        | logistica                      | 2    | dist. 6.3                   |
| `#1c2130` | `--color-paper-soft`        | logistica                      | 1    | dist. 5.2                   |
| `#1d2939` | `--color-surface`           | dashboard, finanzas            | 4    | dist. 6.7                   |
| `#1e2531` | `--color-surface`           | chat                           | 3    | dist. 8.1                   |
| `#1f2531` | `--color-surface`           | chat                           | 1    | dist. 7.5                   |
| `#1f2532` | `--color-paper-soft`        | dashboard, finanzas, logistica | 33   | dist. 6.9                   |
| `#22b8cf` | —                           | dashboard                      | 2    | N/A                         |
| `#232936` | `--color-surface`           | todos                          | 141  | exacto                      |
| `#242a3d` | `--color-surface-2`         | logistica                      | 2    | ver nota                    |
| `#262d3a` | `--color-line`              | chat, logistica                | 41   | ver nota                    |
| `#272d3a` | `--color-surface`           | logistica                      | 1    | dist. 6.9                   |
| `#2b3240` | `--color-surface-2`         | todos                          | 67   | exacto                      |
| `#313847` | `--color-line`              | todos                          | 151  | exacto                      |
| `#32d583` | `--color-pine-ink` (dark)   | dashboard, finanzas, logistica | 27   | exacto                      |
| `#343c4d` | `--color-surface-3`         | logistica                      | 1    | dist. 1.0                   |
| `#3641f5` | `--color-copper-dark`       | dashboard, finanzas            | 4    | exacto                      |
| `#3a4256` | `--color-line-strong`       | logistica                      | 10   | dist. 6.0                   |
| `#3a51e6` | `--color-copper-dark`       | chat                           | 7    | ver nota                    |
| `#3e4658` | `--color-line-strong`       | todos                          | 88   | exacto                      |
| `#3fbf87` | `--color-pine-ink` (dark)   | chat                           | 7    | ver nota                    |
| `#465fff` | `--color-copper`            | todos                          | 94   | exacto                      |
| `#4a5265` | `--color-line-strong`       | logistica                      | 5    | dist. 21.4                  |
| `#4a5568` | `--color-line-strong`       | chat                           | 19   | dist. 25.0                  |
| `#4f9cf9` | —                           | logistica                      | 2    | N/A                         |
| `#4fd39a` | `--color-pine-ink` (dark)   | chat                           | 4    | ver nota                    |
| `#6f7889` | `--color-ink-faint`         | chat                           | 26   | ver nota (contraste)        |
| `#7592ff` | `--color-copper-ink` (dark) | todos                          | 68   | **punto 1**, ver DECISIONES |
| `#8a93a3` | `--color-ink-faint`         | chat, logistica                | 12   | dist. 11.7                  |
| `#8b93a4` | `--color-ink-faint`         | chat                           | 16   | dist. 10.5                  |
| `#9099ab` | `--color-ink-faint`         | todos                          | 321  | exacto                      |
| `#93a9ff` | `--color-copper-ink` (dark) | chat                           | 10   | dist. 18.4                  |
| `#9ca3af` | `--color-ink-faint`         | dashboard, finanzas            | 17   | dist. 16.1                  |
| `#9cb9ff` | `--color-copper-ink` (dark) | todos                          | 4    | exacto                      |
| `#a9bcff` | `--color-copper-ink` (dark) | logistica                      | 1    | dist. 13.3                  |
| `#b9aefc` | `--color-visited` (dark)    | logistica                      | 1    | dist. 31.2                  |
| `#c8cfdb` | `--color-ink-soft`          | todos                          | 112  | exacto                      |
| `#d1d5db` | `--color-ink-soft`          | dashboard, finanzas            | 6    | dist. 10.8                  |
| `#e6eaf2` | `--color-ink`               | chat                           | 5    | dist. 21.4                  |
| `#eab308` | —                           | dashboard                      | 1    | N/A                         |
| `#f04438` | `--color-rust`              | dashboard, finanzas, logistica | 22   | exacto                      |
| `#f59e0b` | —                           | dashboard                      | 1    | N/A                         |
| `#f5a03c` | `--color-amber`             | dashboard, logistica           | 4    | **punto 2**, ver DECISIONES |
| `#f5f7fa` | `--color-ink`               | todos                          | 141  | exacto                      |
| `#f79009` | `--color-amber`             | dashboard, finanzas            | 14   | exacto                      |
| `#f87171` | `--color-rust-ink` (dark)   | chat                           | 1    | dist. 64.7                  |
| `#f97066` | `--color-rust-ink` (dark)   | logistica                      | 3    | ver nota                    |
| `#ff6b57` | `--color-rust`              | chat                           | 1    | dist. 52.0                  |
| `#ffb95e` | `--color-amber-ink` (dark)  | chat, logistica                | 10   | **nuevo, punto 2**          |
| `#ffffff` | `--color-white`             | todos                          | 44   | exacto                      |

**Total cubierto**: 57/57 hexes (17 exactos, 1 nuevo token, 5 fuera de
alcance por ser color de estado dinámico documentados abajo, 34 colapsados a
un token existente).

## Casos que no fueron un colapso directo

**`#262d3a` (41, chat + logistica) → `--color-line`.** Es el único caso con
uso mixto real: ~22 veces como `border` y ~14 como `background` de fila
activa/hover. Numéricamente el más cercano es `--color-surface` (dist. 6.4),
pero el rol dominante es borde (`border-right`, `border-bottom`,
`border-top`) intercalado en los **mismos** archivos con `#313847`
(`--color-line`, exacto) para el mismo propósito — sidebar, header, filas de
lista. No hay una jerarquía de dos niveles deliberada (un borde de sección
más fuerte y uno de fila más débil): ambos hexes aparecen indistintamente
para separadores de igual peso visual. Se colapsa al rol que domina.

**`#1f2532` (33, dashboard + finanzas + logistica) → `--color-paper-soft`.**
Siempre es `background` de una franja recortada dentro de una card en
`--color-surface` (footer de nota de equipo, fila de totales de una tabla,
footer de paginación), separada por `border-top: var(--color-line)`. Es el
mismo patrón que ya usan `#1b2231`, `#1c2130` y `#151d2b` (franja/chip
recesado dentro de una superficie) — los cuatro colapsan a `--color-paper-soft`,
consistente con la jerarquía documentada en `globals.css`
(`canvas < section < card`, y `--color-section-bg` ya es
`--color-paper-soft`): la franja recesada "retrocede" al nivel de sección.

**`#3a51e6` (7, chat) → `--color-copper-dark`.** Es literalmente el hover de
los botones primarios (`background:#465fff` → `style-hover:#3a51e6`), el
mismo patrón que ya define `globals.css:336`
(`.btn-primary { ... hover:bg-copper-dark hover:border-copper-dark }`).
Dist. 22.3 al valor real de `--color-copper-dark`, pero el rol es idéntico
letra por letra al de un token que la app ya usa para exactamente esto.

**`#3fbf87` y `#4fd39a` (7 y 4, chat) → `--color-pine-ink` (dark).** Aparecen
en el mismo componente ("Evento" embebido y badges "Completado"/"Hecha") como
si fueran dos verdes distintos — borde/ícono en `#3fbf87`, texto del badge en
`#4fd39a` — pero los dos caen en el mismo radio de `--color-pine-ink` (dist.
25.9 y 37.1) y bastante lejos de cualquier otro token (`--color-pine` base
está a dist. 111.6: sobre fondo oscuro el verde bosque sin ajustar es casi
invisible, la misma razón por la que `--color-pine-ink` existe). No hay
motivo semántico para dos verdes de "hecho/completado" en el mismo flujo —
es deriva de mockup, no una jerarquía a preservar. Colapsan al mismo token.

**`#f97066` (logistica) → `--color-rust-ink` (dark).** El propio script del
mockup lo nombra `RED_INK` (`logistica.dc.html:973`,
`const AMBER = '#f5a03c', AMBER_INK = '#ffb95e', RED = '#f04438', RED_INK = '#f97066'`),
exactamente el rol que ya cumple `--color-rust-ink`. Igual que con
`--color-copper-ink` en el punto 1: se prefiere el token ya validado y
consumido en la app antes que fijar un hex nuevo por una diferencia de tono.

**`#6f7889` (26, chat) → `--color-ink-faint`.** A diferencia de sus vecinos
más cercanos de ink-faint (`#8a93a3`, `#8b93a4`, `#9ca3af`, todos a
dist. 10-16 y ya con contraste ≥4.5:1 en el propio mockup), `#6f7889` está a
dist. 57.7 y **no pasa** el piso de texto: 3.67:1 sobre `--color-paper-soft`,
3.28:1 sobre `--color-surface` (se usa como placeholder de input e ícono de
búsqueda). Colapsar a `--color-ink-faint` no es solo consolidar — sube el
contraste a 5.69:1 / 5.08:1. Ver `docs/DECISIONES.md#2026-09-08`.

**`#242a3d` (logistica) → `--color-surface-2`.** Es el primer stop de un
`linear-gradient(180deg, #242a3d 0%, #232936 60%)` sobre una card destacada
(borde `rgba(70,95,255,0.45)`). El segundo stop ya es `--color-surface`
exacto, así que colapsar el primero también a `--color-surface` aplanaría el
degradé a un color sólido y borraría el único highlight del mockup para esa
card. `--color-surface-2` (dist. 11.0, un paso más claro) conserva el efecto
sin inventar un token nuevo.

**`#4a5265` (logistica) → `--color-line-strong`.** Dist. 21.4, la más floja
del lote de "vecino claro". Se usa como punto neutro de un estado "sin
clasificar" (`dot: '#4a5265'`) junto a un borde en `#3a4256` (que sí colapsa
limpio a `--color-line-strong`, dist. 6.0) — el colapso iguala las dos
variantes que en el mockup eran sutilmente distintas. Es un detalle de 9px en
un estado por defecto (no un nivel de jerarquía real como paper/surface/card),
así que se acepta la pérdida en vez de fijar un token para un solo dot.

## Punto 1 y punto 2 (decisión con contraste medido)

Ver `docs/DECISIONES.md#2026-09-08` para los números completos. Resumen:

- **`#7592ff` → se usa `--color-copper-ink`, el hex desaparece.** No se tocó
  el valor oscuro de `--color-copper-ink` (`#9cb9ff`): lo consumen 27 archivos
  ya en producción y su contraste (7.49-8.38:1) es mejor que el de `#7592ff`
  (5.07-5.68:1). Cambiar el token para que el rediseño no tuviera que
  actualizar un literal habría retonificado 27 pantallas existentes por una
  diferencia de tono de un mockup.
- **`--color-amber-ink` es nuevo** (claro `#a15d05`, oscuro `#ffb95e` — este
  último es el hex exacto que ya usan los cuatro mockups 10 veces). Contraste
  medido: claro 4.62-4.92:1 sobre `paper`/`surface`/`paper-soft`; oscuro
  8.57-10.35:1. `--color-amber` (`#f79009`) mide 2.21-2.31:1 en claro — muy
  por debajo del piso de texto, el hueco que la regla `-ink` de `CLAUDE.md` ya
  predecía.
- `#f5a03c` (el otro hex de "AMBER"/"AMBER_INK" en el propio script de
  `logistica.dc.html:973`) es el **relleno** que acompaña a `#ffb95e`
  (texto): dots de estado y el ícono de "En nacionalización". Sigue la regla
  ya escrita en `CLAUDE.md` — el hue base manda en rellenos, sin variante de
  tema — y colapsa a `--color-amber`, aunque la distancia (53.5) sea la más
  grande de toda la tabla: no aplica el piso de contraste de texto porque no
  es texto.

## Colores excluidos (no son tokens de UI)

Cinco hexes no entran en la tabla de tokens de diseño porque no son
decorativos: representan el color de un **estado/fase configurable**, el
mismo patrón que ya describe el comentario de `--viz-*` en `globals.css`
("los colores de `vehicle_states` ... se usan solo como punto de identidad
junto a la etiqueta") y que en la app real sale de una fila de la base de
datos (`src/components/ui/color-picker.tsx` expone la paleta con la que se
configuran), no de una variable CSS fija:

- `#eab308`, `#f59e0b`, `#22b8cf` — `dashboard.dc.html:450`, el mapa
  `DOT` de fases logísticas (patio/grúa/chapería/puerto/terrestre/aduana).
  `#eab308` es, de hecho, el mismo swatch amarillo del picker real.
- `#4f9cf9`, `#0891b2` — `logistica.dc.html:1037-1039`, `faseDot` por
  vehículo (color de la fase de cada fila, ilustrando datos, no UI fija).

Ninguna pantalla real necesita escribir estos hexes a mano tampoco: en la
implementación saldrían del registro de la fase/estado, igual que hoy.

## Guías (zona oscura del editor)

Cubre los 18 hexes / 125 usos de la zona oscura de `Guias.dc.html`
(encabezado, lienzo, panel, barra de estado) — el detalle línea por línea
vive en `docs/rediseno/guias-plan.md` §5.a y §5.d. Mismo método: distancia
RGB euclidiana contra los valores oscuros de `globals.css`.

| Hex                                           | Token                                                       | Mockups | Usos | Nota                                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------- | ------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| `#313847`                                     | `--color-line`                                              | guías   | 23   | exacto                                                                                                            |
| `#9099ab`                                     | `--color-ink-faint`                                         | guías   | 23   | exacto (excepción: la bajada va en `--color-ink-soft`)                                                            |
| `#f5f7fa`                                     | `--color-ink`                                               | guías   | 9    | exacto                                                                                                            |
| `#1b202b`                                     | `--color-paper-soft`                                        | guías   | 9    | exacto                                                                                                            |
| `#465fff`                                     | `--color-copper`                                            | guías   | 8    | exacto                                                                                                            |
| `#3e4658`                                     | `--color-line-strong`                                       | guías   | 8    | exacto                                                                                                            |
| `#151922`                                     | `--color-paper`                                             | guías   | 7    | exacto                                                                                                            |
| `#c8cfdb`                                     | `--color-ink-soft`                                          | guías   | 7    | exacto                                                                                                            |
| `#9cb9ff`                                     | `--color-copper-ink` (dark)                                 | guías   | 6    | exacto                                                                                                            |
| `#232936`                                     | `--color-surface`                                           | guías   | 5    | exacto (salvo el `th`, que va en `--color-surface-3`)                                                             |
| `#ffffff`                                     | `--color-white` (sobre copper) / `--color-ink` (`strong`)   | guías   | 3    | **nuevo, por rol**                                                                                                |
| `#fda29b`                                     | `--color-rust-ink` (dark)                                   | guías   | 3    | exacto · **nuevo**                                                                                                |
| `#e6eaf2`                                     | `--color-ink`                                               | guías   | 1    | dist. 21.4 · ya en la tabla (desde `chat`)                                                                        |
| `#3641f5`                                     | `--color-copper-dark`                                       | guías   | 1    | exacto · ya en la tabla                                                                                           |
| `#ffb95e`                                     | `--color-amber-ink` (dark)                                  | guías   | 1    | exacto · ya en la tabla                                                                                           |
| `#32d583`                                     | `--color-pine-ink` (dark)                                   | guías   | 1    | exacto · ya en la tabla                                                                                           |
| `#0d1017`                                     | `--color-paper-dim`                                         | guías   | 2    | dist. 9.4 · **nuevo**                                                                                             |
| `#c2d6ff`                                     | —                                                           | guías   | 1    | N/A — `a:hover` genérico del mockup; en la app solo toca el `←`, que ya resuelve el hover con `--color-surface-2` |
| `#2b3240`                                     | —                                                           | guías   | 1    | N/A — fondo del toast; lo pinta `sonner`, no se fija a mano                                                       |
| `rgba(70,95,255,.16)`                         | `--color-copper-soft`                                       | guías   | 2    | **nuevo** — Ajustes / «⋯» activos                                                                                 |
| `rgba(50,213,131,.35)` + `rgba(2,122,72,.15)` | `badge badge-pine` (borde `pine-ink/40`, fondo `pine-soft`) | guías   | 1    | **nuevo** — chip «Publicada»                                                                                      |
| `rgba(27,32,43,.92)`                          | `bg-(--color-paper-soft)/92` + `backdrop-blur`              | guías   | 1    | **nuevo** — barra de formato translúcida                                                                          |

Este archivo cubre el frente **oscuro** de los cuatro mockups de arriba más
la zona oscura del editor de guías. El mapeo del primer mockup **claro**
(`Contactos`, opción `1b`), y la pestaña «Sitio»/resultado de búsqueda de
`Guias.dc.html`, viven en [`docs/rediseno/TOKENS-claro.md`](./TOKENS-claro.md),
con el mismo método pero medido contra los valores claros de `globals.css`.
