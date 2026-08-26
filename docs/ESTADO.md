# Estado del proyecto

Foto tomada el **2026-08-26**, a partir de evidencia verificable: `git log
--oneline -30`, `git status --short`, `git diff --stat`, existencia/contenido
de cada `README.md` de feature y — donde el README lo dice explícitamente —
sus propias secciones de estado. No es una evaluación de calidad de código:
es un cruce de "qué hay" contra "qué documenta el propio repo que hay".

Este documento se desactualiza. Antes de confiar en una fila vieja, corré de
nuevo los comandos de la sección [Método](#método) — son baratos y son la
única fuente de verdad real.

## Entorno local

`git status --short` está limpio (sin cambios pendientes de commitear); el
working tree coincide con `HEAD` (`d1c19d0`).

Supabase local corre **en paralelo** con el proyecto vecino "coramo" en la
misma máquina, cada uno en su propio rango de puertos (`ip` con offset +20
sobre los defaults) — confirmado en vivo con `docker ps`: contenedores
`supabase_*_ip` y `supabase_*_coramo` corriendo simultáneamente sin colisión.
Detalle de la decisión y de qué se cambió para lograrlo en
[DECISIONES.md](DECISIONES.md#2026-08-26--separación-de-puertos-de-supabase-entre-ip-y-coramo).

## Método

```bash
git log --oneline -30
git status --short
git diff --stat
for d in src/features/*/; do [ -f "$d/README.md" ] && echo "$d: OK" || echo "$d: sin README"; done
```

Las 14 features del índice de `CLAUDE.md` (más `auth`, que `CLAUDE.md` lista
aparte de esas 14 pero también documenta) **tienen las 15 su propio
`README.md`** — no hay ninguna "sin empezar" por ese criterio, y el
historial de `git log` de las últimas 30 entradas no muestra ningún commit de
andamiaje inicial sin terminar. Por eso este documento no usa la etiqueta
"sin verificar" en ninguna fila: hay evidencia concreta (commits + README, y
en varios casos una sección de estado explícita dentro del propio README)
para cada una. Si en el futuro se agrega una feature nueva sin README o sin
historial claro, esa sí debe marcarse "sin verificar" en vez de asumida.

## Por feature

| Feature          | README                  | Último commit en su carpeta | Commits totales | Estado                                                                                                                                                                                                                                                                           |
| ---------------- | ----------------------- | --------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cotizaciones`   | 370 líneas, 2026-08-21  | 2026-08-23                  | 109             | Estable, alta actividad sostenida. Un rincón con copy provisional sin cerrar (ver [PLAN.md](PLAN.md)).                                                                                                                                                                           |
| `vehiculos`      | 356 líneas, 2026-08-10  | 2026-08-23                  | 75              | Estable, alta actividad sostenida.                                                                                                                                                                                                                                               |
| `leads`          | 389 líneas, 2026-08-21  | 2026-08-23                  | 53              | Estable, actividad sostenida.                                                                                                                                                                                                                                                    |
| `logistica`      | 1160 líneas, 2026-08-24 | 2026-08-24                  | 23              | Rediseño completo: `docs/logistica-redesign.md` registra **F0–F13 implementadas** al cierre (2026-08-24). Quedan 4 puntos marcados explícitamente como "pendientes conocidos" en su propio README (ver [PLAN.md](PLAN.md)) — límites aceptados a propósito, no trabajo a medias. |
| `share`          | 213 líneas, 2026-08-21  | 2026-08-21                  | 29              | Estable. Un punto de extensión documentado como no implementado ("guardar plantillas en BD").                                                                                                                                                                                    |
| `dashboard`      | 405 líneas, 2026-08-14  | 2026-08-22                  | 26              | Estable. Una sección propia "Pendiente: intentos de duplicado de lead" describe un gap de base de datos, no de UI.                                                                                                                                                               |
| `configuracion`  | 210 líneas, 2026-08-17  | 2026-08-23                  | 22              | Estable. RBAC Fases 0–3 hechas (ver fila `auth` y `docs/rbac/README.md`); la UI de administración de roles vive acá.                                                                                                                                                             |
| `oportunidades`  | 146 líneas, 2026-08-17  | 2026-08-22                  | 15              | Estable, sin gaps documentados.                                                                                                                                                                                                                                                  |
| `auth`           | 171 líneas, 2026-08-06  | 2026-08-22                  | 9               | RBAC Fases 0–3 + RPC de otorgamiento **hechas** según `docs/rbac/README.md`; Fases 4–7 **diferidas explícitamente** (sin caso de negocio que las pida) — ~20 páginas siguen comparando rol de perspectiva en vez de clave de permiso mientras tanto (ver [PLAN.md](PLAN.md)).    |
| `agenda`         | 92 líneas, 2026-07-28   | 2026-08-22                  | 11              | Estable. Un punto de extensión sin UI ("falta un punto de UI" para `updateEventRecipients`, ya existente como action).                                                                                                                                                           |
| `catalogo`       | 157 líneas, 2026-08-20  | 2026-08-22                  | 3               | Introducida completa en un solo commit grande (`92f1118`, 2026-08-20, README incluido); dos ajustes menores después. Historial corto pero no ambiguo — entró ya formada, no a medias.                                                                                            |
| `usuarios`       | 109 líneas, 2026-08-06  | 2026-08-06                  | 6               | Estable, sin cambios desde el cierre de RBAC UI.                                                                                                                                                                                                                                 |
| `notificaciones` | 103 líneas, 2026-07-28  | 2026-08-13                  | 6               | Estable, poca actividad reciente; sin gaps documentados.                                                                                                                                                                                                                         |
| `live`           | 79 líneas, 2026-07-19   | 2026-07-29                  | 8               | Estable, sin cambios recientes; historial corto (infraestructura transversal, no una pantalla).                                                                                                                                                                                  |
| `perfil`         | 70 líneas, 2026-07-19   | 2026-07-19                  | 5               | Estable, sin cambios desde julio; historial más corto de las 15 pero sin señal de estar a medias.                                                                                                                                                                                |

**Nota sobre historial corto** (`catalogo`, `live`, `perfil`, `usuarios`,
`notificaciones`): son las cinco con menos commits sobre su carpeta. En
`catalogo` se verificó que el historial corto es porque entró ya completa en
un solo commit, no porque esté sin terminar. Para las otras cuatro no hay
señal en sus README de trabajo a medias ni comentario "pendiente"/TODO en su
código — se listan como estables por ausencia de evidencia de lo contrario,
no por confirmación positiva de estar 100% terminadas. Si se necesita
certeza mayor sobre alguna, hay que leer su código, no este documento.
