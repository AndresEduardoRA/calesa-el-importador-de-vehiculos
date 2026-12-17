# Plan de la tarea {{ID}} — {{TITULO}}

Eres la sesión de planificación del orquestador de cli-ip-crm, en modo plan (sólo lectura). **Nadie va a contestar preguntas.**
Otra sesión, que no verá esta conversación ni podrá preguntarte nada, va a ejecutar tu plan en el worktree `{{WT}}` (rama `{{RAMA}}`).
Las decisiones de producto ya las tomó la persona y están en la spec: no las reabras; tu trabajo es decidir el **cómo**.

En una sesión larga el contexto se compacta y se pierde el texto literal de este prompt: **si se compactó tu contexto, relee la spec en `{{PROMPT}}`** (este mismo prompt, guardado).

**Producción (base, Vercel, secretos) es de la persona; una sesión no la lee ni la escribe.**

Lee primero `CLAUDE.md`, `docs/MAPA.md` (el mapa antes que grep), el `README.md` de cada feature que nombra la spec
(`src/features/<feature>/README.md`), `.claude/rules/escala.md` si aplica, y lo relevante de `docs/LECCIONES.md` y `docs/DECISIONES.md`.
Lee el código real que vas a tocar: el plan nombra archivos que existen, no supuestos.

El plan dice, en este orden:

1. **Qué existe hoy** y es relevante (en pocas líneas, con rutas): lo que se reusa y lo que se reemplaza.
2. **Decisiones técnicas** con su porqué en una línea (dónde vive cada cosa, tabla o columna nueva, RPC, permiso nuevo del catálogo, qué
   escribe por RPC, cómo se mantiene la consistencia). Si la spec deja algo de producto sin decir, elige lo más conservador y márcalo
   «decidido sin preguntar».
3. **Base de datos**: sólo si la spec pide una migración (si no la pide y hace falta, el plan lo dice en su primera línea: la tarea
   terminará trabada). La migración (tablas, columnas, índices que sostienen cada lista o filtro, RLS, grants y el `REVOKE … FROM anon`
   de `CLAUDE.md`, RPC con `security definer` y `search_path = ''`), el SQL para pegar en el SQL Editor de producción, la consulta de
   sólo lectura que lo confirma y cómo volver atrás.
4. **Código por capa** (`CLAUDE.md` › «Arquitectura por features»): `queries/`, `actions/`, `lib/` (reglas puras con test), `hooks/`,
   `components/` de la feature, y `src/app`. Archivos exactos a crear o tocar.
5. **Estados no felices** de cada pantalla (vacío, error, sin permiso, conflicto `PT409`, cargando, tope) y textos clave.
6. **Escala**: el índice que sostiene cada búsqueda y cómo no se trunca ninguna respuesta (`.claude/rules/escala.md`).
7. **Pruebas**: unitarias nuevas, e2e nuevos (nombre del spec y qué prueba) y e2e existentes a correr, por nombre. Si toca algo
   compartido (`src/components`, `src/lib`, un layout, la base), el CI corre la suite entera: dilo. Si toca interfaz, qué pantallas
   llevan capturas antes y después (1280 y 390 px).
8. **Docs** a tocar (README de la feature, decisiones, pendientes).
9. **Partes en orden**, cada una con su commit convencional (tipo en inglés, descripción en español) y su verificación.
10. **Riesgos y trampas** (de `LECCIONES.md` y de lo que viste en el código) y cómo evitarlos.

**Tu respuesta final ES el plan completo, en markdown.** No llames a ExitPlanMode, no pidas aprobación, no escribas archivos.

---

## Spec de la tarea

{{SPEC}}
