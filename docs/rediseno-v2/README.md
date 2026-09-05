# Rediseño v2 — referencia de diseño

Prototipos navegables de los **siete frentes** abiertos en septiembre 2026. No
es código del proyecto: es la referencia visual y de interacción que los
prompts de implementación citan.

Reemplaza a `docs/rediseno/` (Panel Actual / Panel Rediseño), que quedó
obsoleto y **se elimina** en el primer prompt de esta tanda.

## Cómo verlos

Abrí cualquier `.dc.html` directamente en el navegador (doble clic).
`support.js`, `doc-page.js` y `img/` tienen que quedar en esta misma carpeta.

## Cómo leerlos

Todo está con **estilos inline**: los hex, tamaños, radios y espaciados se
leen literales en el markup. Lo calculado (estados, totales, posiciones) vive
en la clase `Component` al final de cada archivo, en `renderVals()`.

**Los prototipos no usan los tokens del proyecto.** Al implementar, traducir a
los tokens y utilidades reales (`--color-*`, `.card`, `.btn`, `.badge`,
`PageHeader`, `Field`, `SegmentedControl`, `DateTimePicker`, `Modal`,
`Drawer`): la referencia manda en **layout, jerarquía, densidad, copy y
comportamiento**, no en el hex exacto.

Los valores de la paleta salen de `src/app/globals.css`, así que el mapeo es
directo: `#465fff` = `--color-copper`, `#1c2333` = `--color-ink`, `#48526b` =
`--color-ink-soft`, `#717c93`/`#98a2b3` = `--color-ink-faint`, `#e7e9ee` =
`--color-line`, `#d3d7e0` = `--color-line-strong`, `#ecfdf3`/`#027a48` =
`--color-pine-soft`/`--color-pine-ink`, `#f04438` = `--color-rust`.

## Los siete frentes

| Prototipo                    | Alcance                                                                                   | Destino en el código                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `Agenda Rediseño.dc.html`    | Header del calendario, chips de día, vista Día, drawer de alta/edición, detalle de evento | `src/features/agenda/**`                                                            |
| `Live Rediseño.dc.html`      | Ventana flotante mínima, modal de configuración, marco con brackets, animación en loop    | `src/features/live/**`, `src/lib/layout/live-camera-store.ts`                       |
| `Contactos Rediseño.dc.html` | Directorio de empresas, personas, categorías y el flujo de uso                            | nueva feature `src/features/contactos/**` + `/configuracion/contactos`              |
| `Cotización Excel.dc.html`   | Configuración de la fórmula como planilla, con precedentes y recálculo en vivo            | `src/features/configuracion/**` (sección Fórmulas)                                  |
| `Editor Artes.dc.html`       | Plantillas personalizadas, zoom/pan, herramientas, inspector contextual, capas            | `src/features/share/editor/**`                                                      |
| `Chat Interno.dc.html`       | Página completa + widget flotante, eventos y tareas desde el chat                         | nueva feature `src/features/chat/**` (necesita tablas nuevas)                       |
| `Informe Avalúo.dc.html`     | Informe de dos páginas: resumen gráfico + desglose                                        | `src/features/share/components/quote-appraisal-card.tsx` y `lib/quote-appraisal.ts` |

## Decisiones que los prototipos toman (y que hay que respetar o cambiar a propósito)

### Agenda

- El título del período es el elemento más grande de la barra del calendario;
  la navegación (`‹ Hoy ›`) es un grupo compacto y el switch Mes/Semana/Día es
  un `SegmentedControl` chico a la derecha, **no** a todo el ancho.
- "Nuevo evento" sube al header de página y es el único botón primario de la
  pantalla: el calendario deja de competir con las acciones.
- El chip de evento lleva hora + título + barra de color por estado, altura
  fija, sin hueco superior.
- En el formulario, **`ends_at` va detrás de un switch** ("Definir hora de
  fin") con atajos de duración. Los dos campos de fecha usan
  `@/components/ui/date-time-picker`, no `<input type="datetime-local">`.
- La visibilidad se elige con tres tarjetas radio; los destinatarios aparecen
  solo con `selected`.
- El detalle tiene jerarquía real en el footer: primaria "Marcar completado",
  secundaria "Editar", y Cancelar/Duplicar/Eliminar en un menú `⋯`.
- El riel de horas de la vista Semana se **deriva de los eventos** de la
  semana (07:00–20:00 como base, se estira): un evento de 05:33 no puede
  dibujarse en otra hora.

### Live

- La ventana flotante muestra **solo cámara y teléfono**. Todo lo demás
  (selects de dispositivo, nombre, redes, tamaño, esquina) va al modal del
  botón ⚙.
- Redimensionable (220–520 px, video 16:9), arrastrable con clamp al
  contenedor, y minimizable a una pastilla con VU + teléfono.
- El marco es hairline + cuatro brackets SVG en las esquinas que pulsan
  desfasados + barrido de luz por los cuatro bordes, todo `pointer-events:
none`.
- La animación en loop (18 s, 4 escenas: subasta → barco → aduana → entrega)
  es geometría + `@keyframes`, abajo a la derecha.
- El enmascarado de montos en live **no** pone puntos: `fmtUsd(n, bare)` ya
  existente solo oculta el símbolo de moneda y deja el número.

### Contactos

- Vive dentro de Configuración (`/configuracion/contactos`), con pestañas
  Empresas / Categorías / Cómo se usa.
- El filtro Todos / Compartidos / Privados es literalmente la política RLS
  `visibility = 'shared' or owner_id = auth.uid()`.
- La pestaña "Usado en" muestra las tres referencias reales:
  `customs_declarations.broker_company_id`, `shipments.carrier_company_id`,
  `vehicle_expenses.contact_company_id`.
- Al eliminar: personas en cascada, referencias en `set null`. Por eso el
  copy recomienda desactivar antes que borrar.

### Cotización estilo Excel

- Amarillo `#fefbe8` = se edita, gris `#fafbfc` = se calcula, verde
  `#ecfdf3` = subtotal. Números en `Geist Mono`, alineados a la derecha.
- Gutter de números de fila, encabezados A/B/C/D y barra de fórmula arriba.
- **Trazado de precedentes**: al elegir una celda, las que la alimentan se
  marcan con borde punteado ámbar. Los precedentes se declaran por **id de
  fila**, nunca por la etiqueta visible.
- Pestañas de hoja abajo (USA · gasolina / China / Oficina). Oficina muestra
  su vacío explicado: `OFFICE_FORMULA_KEYS = []`.
- Panel de totales a la derecha con las dos columnas Dólares / Bolivianos y el
  desglose de qué se convierte al paralelo y qué al oficial.

### Editor de artes

- Rail izquierdo con dos pestañas: **Añadir** y **Plantillas**. Las plantillas
  son el mismo JSON de `EditorDoc` que hoy se copia y pega, guardado con
  nombre, miniatura y alcance (mía / del equipo).
- Workspace gris oscuro, zoom 8–300 % (rueda, ±, Ajustar, 100 %), mano para
  desplazar, `transform-origin: 0 0` en el wrapper del lienzo.
- Herramientas: mover, mano, texto, rectángulo, elipse. Handles en las 8
  esquinas y guías de centrado con snap.
- Inspector contextual (X/Y/W/H, contenido, tamaño, alineación, color,
  opacidad); cuando no hay selección, el panel muestra Documento.
- Capas con ojo y candado (el `locked?` que ya existe en `BaseNode`).

### Chat

- **Los dos**: página completa `/chat` y widget flotante que la espeja.
- Desde el chat se crean eventos y tareas: el modal traduce a lo que existe
  hoy — sin nadie marcado `private`, grupo del equipo con todos marcados
  `public`, cualquier otro caso `selected` + `event_recipients`.
- Cada miembro lleva su badge de rol (`user_role`: owner / admin / advisor).

### Informe de avalúo

- Dos páginas carta con `<doc-page>`: página 1 resumen, página 2 desglose.
- Un solo número manda: el total, con su equivalente en Bs al lado. La
  garantía de participación va aparte y dice que no suma.
- "Cómo se compone" es una **barra apilada** con su tabla; los anchos se
  derivan del monto, igual que el porcentaje.
  **Corrección (2026-09-05): son cuatro tramos, no cinco.** El tramo «Flete y
  gastos hasta Bolivia» del prototipo son componentes del CIF, que en
  `computeQuote` es sólo base imponible y nunca entra al total: sumarlo infla
  el total en $1.155. Ya está resuelto en el código — el flete se muestra como
  composición del CIF. Y cinco resultó ser el caso USA, no la forma del modelo:
  China tiene tres tramos (su snapshot fusiona impuestos y póliza) y Oficina
  uno. Ver `docs/DECISIONES.md`, entrada del 2026-09-05.
- Todos los números salen de una sola tabla de montos: la barra, los
  porcentajes, los subtotales y los dos totales no pueden divergir.
- Conversión mixta declarada al pie: lo de afuera al paralelo, impuestos y
  póliza al oficial.
- Piso tipográfico 9 pt y grises de texto ≥ 4,5:1 de contraste.
