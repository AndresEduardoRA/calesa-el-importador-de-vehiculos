# Mapeo hex → token del rediseño de Contactos (frente claro)

`TOKENS.md` mide distancia RGB contra los valores **oscuros** de
`globals.css` porque los cuatro mockups que cubre (`chat`, `dashboard`,
`finanzas`, `logistica`) eran solo dark. `Contactos.dc.html` es el primer
mockup **claro** del rediseño, así que este archivo repite el mismo método
—hex del mockup → token existente o nuevo, con la distancia y el porqué—
pero midiendo contra los valores **base (claros)** de `globals.css` (`:77-96`
y `:141-145`).

Cubre los 23 colores que aparecen en el markup de la opción `1b`
(`Contactos.dc.html:270-476`) más los tres del chip de visibilidad, que viven
en el `decorate()` compartido del script (`:584-589`). La opción `1a` no se
implementó (descarte documentado en `contactos-plan.md`) y no está acá.

- **Nota "exacto"**: el hex ya es, dígito por dígito, el valor claro del
  token.
- El resto son colisiones cercanas, colapsadas al token existente más
  próximo. El criterio de desempate, a diferencia de `TOKENS.md`, no es solo
  la distancia: es **cuál de los dos candidatos conmuta con el tema**. La
  escala `gray-*` no tiene override en `.dark` (`globals.css:231-260` solo
  redefine los tokens semánticos), así que un gris exacto pero sin variante
  oscura pierde contra un token semántico un poco más lejos — la misma lógica
  que ya usa el punto 1 de `TOKENS.md` para preferir `--color-copper-ink`
  sobre fijar `#7592ff` a mano.

## Exactos — el mockup ya está escrito en tokens del proyecto

| Hex del mockup            | Usos en `1b` | Token                                                                                                                                   |
| ------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `#e7e9ee`                 | 27           | `--color-line` (`:85`)                                                                                                                  |
| `#48526b`                 | 14           | `--color-ink-soft` (`:83`)                                                                                                              |
| `#1c2333`                 | 14           | `--color-ink` (`:82`)                                                                                                                   |
| `#717c93`                 | 9            | `--color-ink-faint` (`:84`)                                                                                                             |
| `#465fff`                 | 8            | `--color-copper` (`:88`)                                                                                                                |
| `#fdfdfe`                 | 5            | `--color-surface` (`:79`) = `--color-card-bg` (`:145`)                                                                                  |
| `#3641f5`                 | 4            | `--color-copper-dark` (`:89`); como color de **texto** (el enlace «Sumar» y el ícono del panel de ayuda), `--color-copper-ink` (`:109`) |
| `rgba(15,23,42,.04)`      | 3            | `--shadow-theme-sm` (`:148`), lo que ya aplica `.card` (`:315-319`)                                                                     |
| `#f2f4f7`                 | 3            | `--color-surface-3` (`:81`) — fondo de la cabecera de grupo y de la píldora de conteo                                                   |
| `rgba(70,95,255,.12)`     | 2            | `--color-copper-soft` (`:90`)                                                                                                           |
| `#d3d7e0`                 | 2            | `--color-line-strong` (`:86`)                                                                                                           |
| `#fafbfc`                 | 1            | `--color-paper-soft` (`:142`) = `--color-section-bg` (`:143`) — la clase `.section` que la página ya usa                                |
| `#a15d05` (visFg privada) | 1            | `--color-amber-ink` (`:116`) — ver [El chip "Privada"](#el-chip-privada-y-por-qué-no-hay-color-amber-soft)                              |
| `#027a48`, `#f7f8fa`      | 2            | `--color-pine` (`:92`), `--color-paper` (`:77`) — chrome del mockup (topbar/sidebar), no de la pantalla implementada                    |

## Colapsados al token semántico más cercano

| Hex                                                                           | Token exacto que existe (sin override en `.dark`) | Token usado           | Distancia / motivo                                                                                                                         |
| ----------------------------------------------------------------------------- | ------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `#344054` (11: texto de "Editar"/"¿Cómo funciona?"/"WhatsApp"/"Copiar datos") | `--color-gray-700`                                | `--color-ink-soft`    | Mismo rol que `#48526b` (ya exacto arriba) en botones secundarios; `gray-700` no conmuta.                                                  |
| `#667085` (4: kickers de panel — "Datos", "Encargados", "Dónde aparece")      | `--color-gray-500`                                | `--color-ink-faint`   | Es el mismo kicker que ya usa `.kicker`/`ink-faint` en el resto de la app.                                                                 |
| `#e4e7ec` (1: borde del chip de relación)                                     | `--color-gray-200`                                | `--color-line`        | Un paso más claro que `--color-line` (`#e7e9ee`), diferencia imperceptible; `gray-200` no conmuta.                                         |
| `#98a2b3` (1: ícono de la lupa del buscador)                                  | `--color-gray-400`                                | `--color-ink-faint`   | Ícono apagado — mismo rol que ya usa `list-search.tsx:47`.                                                                                 |
| `#ecf3ff` (fondo de la fila seleccionada de la lista)                         | `--color-brand-50`                                | `--color-copper-soft` | Formulación distinta a propósito (sólido vs. alpha 12%): `brand-50` no conmuta con el tema y `copper-soft` sí (`globals.css:244`).         |
| `#f2f4f7` **como borde** entre filas de un mismo grupo (`:361`)               | —                                                 | `--color-line`        | Mismo hex que arriba, rol distinto: acá separa filas, no rellena — es el rol que ya cumple `--color-line` en el resto de listas de la app. |

## El chip "Privada" y por qué no hay `--color-amber-soft`

El mockup pinta "Privada" con tres valores (`decorate()`, `:587-589`):
`visFg:#a15d05`, `visBg:#fffaeb`, `visBorder:rgba(161,93,5,.4)`. Los tres
colapsan a piezas que **ya existen**, sin agregar ningún token:

| Rol del mockup | Hex                 | Se usa                                                                                                                                                                                                                                                                                  |
| -------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Texto          | `#a15d05`           | `--color-amber-ink` (`:116`) — **exacto**, ya está en `TOKENS.md` (agregado para `logistica`/`dashboard`) y es el único ámbar que mide 4.5:1+ en claro (`docs/DECISIONES.md#2026-09-08`: 4.62-4.92:1, contra 2.21-2.31:1 de `--color-amber` sin ajustar y 3.28-3.43:1 de `warning-600`) |
| Fondo          | `#fffaeb`           | `bg-amber-50` de Tailwind (`dark:bg-amber-500/15`) — el mismo patrón que ya usa `TONE_CHIP.warn` en `logistica/components/inbox/inbox-group.tsx:13` para un chip ámbar sin `.badge-*`; **no** se crea `--color-amber-soft`                                                              |
| Borde          | `rgba(161,93,5,.4)` | `border-(--color-amber-ink)/40` — el mismo idioma `/40` que ya usan `.badge.badge-pine/copper/rust` (`globals.css:631-641`)                                                                                                                                                             |

`--color-amber-ink` sobre `bg-amber-50` mide **4.95:1** en claro (misma
familia de superficie que `paper-soft`, ya medido en `DECISIONES.md`) y
**6.53:1** en oscuro sobre `amber-500/15` — pasa el piso de 4.5:1 en los dos
modos sin fijar un hex nuevo. Es la razón por la que `contactos-plan.md`
(§0.5) preguntó "¿pará y decí qué encontraste?": la respuesta es que sí había
un patrón existente, solo había que combinar las dos piezas correctas
(`--color-amber-ink` para texto, `bg-amber-50` para fondo) en vez de crear
una tercera.

## Nuevos — sin token semántico previo

| Hex del mockup                                 | Dónde                                       | Token / clase usada          | Nota                                                                                                                                                                       |
| ---------------------------------------------- | ------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#c3c9d4` (4: chevrones)                       | Fila de la lista y filas de "Dónde aparece" | `--color-ink-faint`          | Sigue el precedente del repo (la tabla vieja de empresas ya pintaba su chevron con `ink-faint`), no `--color-line-strong`.                                                 |
| `rgba(70,95,255,.05)`                          | Fondo del panel "¿Cómo funciona?"           | `bg-(--color-copper)/5`      | Al 5%, no `--color-copper-soft` (que es 12%, más del doble de fuerte).                                                                                                     |
| `rgba(70,95,255,.3)`                           | Borde del panel "¿Cómo funciona?"           | `border-(--color-copper)/30` | —                                                                                                                                                                          |
| `#7c3aed` (1: ícono "Declaraciones de aduana") | Panel "Dónde aparece"                       | `--color-ink-faint`          | En el mockup coincide con el color de la categoría "Despachante", pero acá no identifica un rubro — es un acento decorativo de fila. Se deja neutro; el dato es el número. |
| `#d97706` (1: ícono "Gastos de vehículos")     | Panel "Dónde aparece"                       | `--color-ink-faint`          | Mismo motivo: coincide con "Chapería / taller" en el mockup, pero acá no compite con nada — neutro.                                                                        |

## Colores excluidos (no son tokens de UI)

`#2563eb`, `#7c3aed` (también arriba, como ícono), `#d97706` (ídem),
`#059669`, `#0891b2`, `#dc2626` y el fallback `#94a3b8` (`Contactos.dc.html:482-489`,
`:521-522`) son **los mismos valores** que
`src/features/contactos/lib/category-colors.ts:8-17`. No se traducen a
token: son el color de un **rubro configurable** — dato de negocio, no diseño
de UI fija — el mismo patrón que `TOKENS.md` ya documenta para
`vehicle_states` en su sección de exclusiones. El chip de rubro de la ficha
(`catBg` = color + `1f`, borde y texto = color, `Contactos.dc.html:392`) es
exactamente `TagPill` (`src/components/ui/tag-pill.tsx`, que usa
`${color}20`): se reusa tal cual, no se reescribe.

## Guías (pestaña «Sitio» y resultado de búsqueda)

Cubre los 14 hexes de la zona clara de `Guias.dc.html`: la pestaña «Sitio»
(`.vista-sitio`, dentro del editor pero medida contra los valores claros
porque fija `color-scheme: light`) y la tarjeta de resultado de búsqueda que
imita a Google. El detalle línea por línea vive en
`docs/rediseno/guias-plan.md` §5.b y §5.c.

### Pestaña «Sitio»

| Hex del mockup       | Usos | Token                | Nota                                                                                                          |
| -------------------- | ---- | -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `#101828`            | 4    | `--color-ink`        | 19.6 · fila nueva                                                                                             |
| `#e7e9ee`            | 3    | `--color-line`       | exacto · ya                                                                                                   |
| `#48526b`            | 2    | `--color-ink-soft`   | exacto · ya                                                                                                   |
| `#667085`            | 2    | `--color-ink-faint`  | 21.5 · ya                                                                                                     |
| `#1c2333`            | 1    | `--color-ink`        | exacto · ya                                                                                                   |
| `#3641f5`            | 1    | `--color-copper-ink` | exacto · ya                                                                                                   |
| `#465fff`            | 1    | `--color-copper`     | exacto · ya — hue base en un borde decorativo, lo que `CLAUDE.md` permite                                     |
| `#f2f4f7`            | 1    | `--color-surface-3`  | exacto · ya                                                                                                   |
| `#ffffff`            | 1    | `--color-surface-2`  | exacto en claro · fila nueva — la página                                                                      |
| `#2a31d8`            | 1    | `--color-copper-ink` | 35.2 · fila nueva (misma resolución que `puertos-plan.md` §7.b, que nunca llegó a este archivo)               |
| `#ecf3ff`            | 1    | —                    | N/A acá — ya tiene fila arriba (→ `copper-soft`), pero en Sitio no hay píldora de categoría, es etiqueta mono |
| `#e4e7ec`            | 1    | `--color-surface-3`  | fila nueva por rol — relleno del avatar sin foto (arriba, el mismo hex es un borde y va a `--color-line`)     |
| `#98a2b3`            | 1    | —                    | N/A — el placeholder de portada ausente no existe en Sitio (el sitio no dibuja portada ausente)               |
| `#eef1f6`, `#e4e8ef` | 1+1  | —                    | N/A — ídem, rayado del placeholder de portada                                                                 |

### Resultado de búsqueda

Imita la paleta de Google; se resuelve por rol, no por distancia — la
tarjeta sigue el tema (queda fuera de `.vista-sitio`).

| Hex       | Token                | Distancia / motivo                                                                                                            |
| --------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `#ffffff` | `--color-surface`    | 2.4 · fila nueva                                                                                                              |
| `#5f6368` | `--color-ink-faint`  | 52.9 · fila nueva — el más cercano sería `--color-ink-soft` (28.8) pero se deja para la descripción, conservando la jerarquía |
| `#1a0dab` | `--color-copper-ink` | 94.7 · fila nueva                                                                                                             |
| `#4d5156` | `--color-ink-soft`   | 21.6 · fila nueva                                                                                                             |
| `#313847` | `--color-line`       | ya tiene fila — borde de la tarjeta                                                                                           |

## Ver también

`TOKENS.md` cubre el frente oscuro (`chat`, `dashboard`, `finanzas`,
`logistica`, y la zona oscura de `Guias.dc.html`); este archivo cubre los
mockups claros: `Contactos` (opción `1b`) y la pestaña «Sitio»/resultado de
búsqueda de `Guias.dc.html`. Ninguno de los dos se fusiona con el otro: los
métodos de medición son distintos (oscuro vs. claro) y mezclarlos perdería la
trazabilidad de contra qué valores se midió cada fila.
