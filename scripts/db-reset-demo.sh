#!/usr/bin/env bash
# =====================================================================
# db-reset-demo.sh — reset de la base local con el seed demo, sin verificar
# =====================================================================
#
#   pnpm db:reset:demo    migraciones + supabase/seed-demo/ (nueve archivos)
#   pnpm db:reset         volver al seed de prod (supabase/seed/)
#
# Es el mismo `supabase db reset --sql-paths …` que arma verify-demo.sh, pero
# sin correr ningún verify:* ni volver al seed de prod al final. Sirve para
# desarrollar la web pública (../elimportador-web) sobre asesores y lotes
# publicados. Ver supabase/seed-demo/README.md.
#
# Mismas guardas que verify-demo.sh: la CLI fijada del repo (nunca `pnpm dlx supabase`)
# y sólo en un carril (la base de la principal es de la persona y no se resetea).
# =====================================================================
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# Sólo en un carril (su stack, su base): la base de la principal es de la persona y no se resetea (docs/DECISIONES.md, 2026-12-17).
# shellcheck source=lib/carril.sh
source "$REPO_ROOT/scripts/lib/carril.sh"
exigir_carril "db:reset:demo"

# La CLI fijada en package.json (2.109.1), nunca la global ni `pnpm dlx supabase`: otra versión deja a `anon` con privilegios que
# las migraciones no pretenden (.claude/rules/migraciones.md, «Supabase local»).
supabase() { "$REPO_ROOT/node_modules/.bin/supabase" "$@"; }
if [[ ! -x "$REPO_ROOT/node_modules/.bin/supabase" ]]; then
  echo "ERROR: falta la CLI de Supabase del repo (node_modules/.bin/supabase): correr pnpm install." >&2
  exit 2
fi

# Lista de los nueve archivos demo (compartida con verify-demo.sh).
source "$REPO_ROOT/scripts/demo-seed-files.sh"

echo "== cargando el seed demo (supabase db reset --sql-paths …) =="
if ! supabase db reset "${SQL_PATH_FLAGS[@]}"; then
  echo "ERROR: el reset con el seed demo falló (ver el SQL arriba)." >&2
  exit 2
fi

echo
echo "OK — la base local tiene el seed demo. Para volver al de prod: pnpm db:reset"
