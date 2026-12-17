# Pendientes

Lo descubierto y no hecho, una línea cada uno. Se borra la línea al cerrarlo. Los pendientes anteriores al orquestador siguen en
`docs/PLAN.md` hasta que la poda de docs los traiga aquí.

- Encender `DEPS_MENSUAL` y `KIT_SEMANAL` (`scripts/orquestador/config.env`) cuando termine la primera tanda; antes, comprobar que la
  tarea de dependencias pasa el hook de ip (`pnpm update` sólo con «permite: dependencias»).
- `docs/PLAN.md`, `docs/ESTADO.md` y los diagnósticos de `docs/` son anteriores al flujo: podarlos y traer lo vigente a este archivo y a
  `docs/DECISIONES.md`.
- No hay e2e nocturno en `ci.yml`: la «noche roja» del orquestador no se dispara en ip mientras no exista.
- `vehicle_documents` es borrado suave y no limpia sus objetos de Storage (`CLAUDE.md` › «Las cuatro capas»).
- El CI no comprueba que una migración nueva vaya después de la última integrada (la guarda `orden-de-migraciones` del kit no se
  trajo: fija el sha de la base del kit, y ip tiene tres aplastadas propias).
