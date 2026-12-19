---
name: feature
description: Implementa un caso de uso completo de cli-ip-crm respetando la arquitectura por features y la capa de datos, con tests, README de la feature y mapa al día. Úsala cuando pidan una feature, pantalla o caso de uso nuevo.
argument-hint: '<qué tiene que poder hacer quién>'
---

# /feature $ARGUMENTS

1. **Orientarte sin explorar.** Lee `docs/MAPA.md` (lo genera `bash scripts/mapa.sh`) y el `README.md` de las features que toca
   (`src/features/<feature>/README.md`). Busca con grep en `docs/LECCIONES.md` y `docs/DECISIONES.md` lo de la feature y del tipo de
   cambio (una RPC, un e2e, una lista que crece). Recién después abre código, y sólo el que el mapa señala. Trabaja en una rama
   (`docs/FLUJO.md`).
2. **Ubicarla.** Decide en qué feature vive (`CLAUDE.md` › «Arquitectura por features» y «Qué vive fuera de features»). Si no encaja
   en ninguna y crees que hace falta una feature nueva, **para y pregunta**: es una decisión de arquitectura, no de implementación.
3. **Permiso y base.** ¿Qué permiso o política protege esto? Si hace falta una migración y la spec no la pide, **para**: en ip una
   migración la aplica la persona a mano en producción (`docs/FLUJO.md` › «Migraciones»).
4. **Implementar** por capas (`.claude/rules/datos.md` › «Regla de la capa de datos»): `lib/` (reglas puras, con tests) → `queries/`
   (`import 'server-only'`) y `actions/` (`'use server'`, que revalidan) → `components/` y `hooks/` → la página de `src/app`, delgada.
   Ningún componente ni hook consulta Supabase. Filtros en la URL con nuqs. Toda búsqueda con su índice (`.claude/rules/escala.md`).
5. **Estados de pantalla.** Toda pantalla nueva resuelve cargando, vacío, error, sin permiso, conflicto `PT409` y los propios de la
   tarea. Sin eso no está terminada.
6. **Memoria del proyecto.** El `README.md` de la feature al día (lo que es, sin historia); una feature nueva lleva su fila en el índice
   de `CLAUDE.md` (`mapa.sh --check` lo exige); decisión no obvia → `docs/DECISIONES.md`; trampa que costó tiempo → `docs/LECCIONES.md`.
7. **Cerrar** con la skill `entregar`: verifica, deja los docs al día, commitea y publica el PR, que se integra solo con el CI en verde.
   Reporta qué quedó, qué descubriste y qué no hiciste a propósito.
