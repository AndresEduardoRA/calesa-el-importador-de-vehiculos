# AGENTS.md

Guía de entrada para Codex. La guía operativa canónica de este repositorio se
mantiene en [`CLAUDE.md`](CLAUDE.md) para que Claude Code y Codex compartan las
mismas reglas sin duplicarlas.

Antes de inspeccionar, modificar, probar o commitear código:

1. Lee `CLAUDE.md` completo y trátalo como instrucciones obligatorias del
   repositorio, aunque el nombre del archivo sea heredado de Claude Code.
2. Lee el `README.md` de cada feature que toque la tarea. Codex no carga
   `.claude/rules/` solo: lee también las reglas de esa carpeta que cubran lo que
   vayas a tocar (la tabla «Reglas por capa» de `CLAUDE.md`).
3. Para cambios en cotizaciones, empieza por
   `src/features/cotizaciones/README.md` y añade también los README de las
   features relacionadas que vayas a modificar.

## Seguridad de procesos

La protección de `.claude/settings.json` no se ejecuta en Codex. Por eso esta
regla se repite aquí: no uses `pkill` ni `killall`. Esta máquina ejecuta varios
stacks Next.js/Supabase en paralelo. Detén únicamente el PID exacto que hayas
iniciado o un proceso identificado por el puerto específico de este proyecto,
tal como explica `CLAUDE.md`.

## Integridad del working tree

Mismo motivo que la sección anterior: el hook de `.claude/settings.json` que
bloquea `git clean` (con cualquier flag, incluida la forma `git -C <dir>
clean`) y `git reset --hard` no corre en Codex, así que la regla se repite
aquí. `git clean` ya borró en una sesión real una carpeta no trackeada
(`docs/rediseno/uploads/`, 13 capturas) sin dejar rastro en el historial —no
es recuperable ni corriendo `-n` (dry run) primero, porque el siguiente
comando puede ser el real. Para guardar algo no trackeado antes de
inspeccionar otro estado, usa `git stash -u`; para mirar otro commit sin
tocar el working tree no trackeado, usa `git checkout <sha>`.

## Continuidad entre agentes

El historial durable del trabajo es Git y la documentación del repositorio.
Antes de continuar una tarea iniciada en otro agente, revisa `git status`, los
commits recientes y el diff del commit de entrega mencionado por el usuario.
No des por hecho que el resumen conversacional sustituye esas comprobaciones.
