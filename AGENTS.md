# AGENTS.md

Guía de entrada para Codex. La guía operativa canónica de este repositorio se
mantiene en [`CLAUDE.md`](CLAUDE.md) para que Claude Code y Codex compartan las
mismas reglas sin duplicarlas.

Antes de inspeccionar, modificar, probar o commitear código:

1. Lee `CLAUDE.md` completo y trátalo como instrucciones obligatorias del
   repositorio, aunque el nombre del archivo sea heredado de Claude Code.
2. Lee el `README.md` de cada feature que toque la tarea.
3. Para cambios en cotizaciones, empieza por
   `src/features/cotizaciones/README.md` y añade también los README de las
   features relacionadas que vayas a modificar.

## Seguridad de procesos

La protección de `.claude/settings.json` no se ejecuta en Codex. Por eso esta
regla se repite aquí: no uses `pkill` ni `killall`. Esta máquina ejecuta varios
stacks Next.js/Supabase en paralelo. Detén únicamente el PID exacto que hayas
iniciado o un proceso identificado por el puerto específico de este proyecto,
tal como explica `CLAUDE.md`.

## Continuidad entre agentes

El historial durable del trabajo es Git y la documentación del repositorio.
Antes de continuar una tarea iniciada en otro agente, revisa `git status`, los
commits recientes y el diff del commit de entrega mencionado por el usuario.
No des por hecho que el resumen conversacional sustituye esas comprobaciones.
