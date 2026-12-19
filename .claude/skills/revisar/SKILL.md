---
name: revisar
description: Revisión adversarial del diff actual de cli-ip-crm contra las reglas del proyecto antes de commitear.
context: fork
model: sonnet
allowed-tools: Read, Grep, Glob, Bash
---

# /revisar

Revisa `git diff` y `git diff --staged` buscando lo que los lints **no** atrapan. No edites nada:
reporta. Para cada hallazgo: archivo y línea, qué está mal, por qué importa, severidad
(bloquea / debería / menor).

Busca en este orden:

1. **Datos**: una migración que la spec no pide; tabla o función sin el `REVOKE … FROM anon` de
   `.claude/rules/migraciones.md`; policy sin `TO` explícito; `security definer` sin `search_path`; búsqueda sin índice o
   respuesta truncada en silencio (`.claude/rules/escala.md`); un conflicto con `40001` en vez de
   `PT409`; schema cambiado sin `pnpm gen:types` ni `pnpm gen:sql-snapshot`; `createAdminClient()`
   leyendo una tabla de la papelera.
2. **Capa de datos**: un componente, hook o página que consulta Supabase; una action que revalida y un
   `router.refresh()` que repite el render; un `.in()` de seguimiento sin acotar a la página.
3. **Estados no felices**: pantallas sin vacío/error/sin permiso; `PT409` tratado como error
   genérico; destructivas sin confirmación; errores tragados.
4. **Dependencias entre features**: un import del barrel raíz de otra feature (`@/features/<x>`), una
   dependencia invertida (mira «Usa de» en `docs/MAPA.md` antes y después), un barrel de server actions.
5. **Memoria**: feature nueva sin README ni fila en el índice de `CLAUDE.md`, README que ya no
   describe la feature, un pendiente cerrado que sigue en `docs/PENDIENTES.md`, historia en un doc en
   vez de la regla que resultó.

Termina con un veredicto de una línea: **listo para commitear** o **no todavía** y por qué.
