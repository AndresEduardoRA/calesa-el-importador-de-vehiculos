# Rediseño de Panel — referencia de diseño

Prototipo navegable del rediseño de las pantallas de **agenda, actividad,
usuarios, perfil y configuración**. No es código del proyecto: es la
referencia visual y de interacción que los prompts de implementación citan.

## Cómo verlo

Abrí `Panel Rediseño.dc.html` directamente en el navegador (doble clic).
`support.js` tiene que quedar en la misma carpeta. `Panel Actual.dc.html` es
la reconstrucción del estado anterior, para comparar.

La navegación es la del propio prototipo: sidebar y, en móvil, la barra
inferior. El toggle `escritorio/móvil` de la barra superior fuerza el
viewport del prototipo.

## Cómo leerlo

Todo el prototipo está con **estilos inline**: los hex, tamaños, radios y
espaciados del diseño se leen literales en el markup. Los valores calculados
(estilos que dependen del estado, posiciones del grafo) están en la clase
`Component` al final del archivo — `flujos()`, `agenda()`, `usuarios()`,
`actividad()`, `perfil()`, `config()`, una por pantalla.

**El prototipo no usa los tokens del proyecto.** Al implementar, traducir a
los tokens y utilidades reales (`--color-*`, `.card`, `.btn`, `.badge`,
`PageHeader`, `Field`): la referencia manda en layout, jerarquía, densidad,
copy y comportamiento, no en el hex exacto.

## Pantallas y su ruta destino

| Pantalla del prototipo | Ruta                        |
| ---------------------- | --------------------------- |
| Configuración (hub)    | `/configuracion`            |
| Cotización             | `/configuracion/cotizacion` |
| Flujos de estado       | `/configuracion/flujos`     |
| Equipo / Usuarios      | `/configuracion/equipo`     |
| Roles y permisos       | `/configuracion/roles`      |
| Agenda                 | `/agenda`                   |
| Actividad              | `/actividad`                |
| Perfil                 | `/perfil`                   |

Puertos y zonas, y Etiquetas del equipo aparecen en el hub del prototipo
pero **no** tienen implementación decidida todavía.

## Capturas

`capturas/` tiene el hub y los dos modos de Flujos de estado, al ancho del
viewport del prototipo. Son un apoyo: la fuente de verdad es el archivo.
