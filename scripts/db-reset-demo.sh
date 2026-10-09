#!/usr/bin/env bash
# =====================================================================
# db-reset-demo.sh — reset de la base local con el seed demo, sin verificar
# =====================================================================
#
#   pnpm db:reset:demo    migraciones + supabase/seed-demo/ (nueve archivos)
#   supabase db reset     volver al seed de prod (supabase/seed/)
#
# Es el mismo `supabase db reset --sql-paths …` que arma verify-demo.sh, pero
# sin correr ningún verify:* ni volver al seed de prod al final. Sirve para
# desarrollar la web pública (../elimportador-web) sobre asesores y lotes
# publicados. Ver supabase/seed-demo/README.md.
#
# Mismas guardas que verify-demo.sh: CLI instalada (nunca `pnpm dlx supabase`)
# y no desde un worktree (el stack `supabase_db_ip` es uno solo).
# =====================================================================
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

if [[ "$(git rev-parse --git-dir)" != "$(git rev-parse --git-common-dir)" ]]; then
  echo "ERROR: db:reset:demo resetea la base local y el stack es uno solo; no se corre desde un worktree." >&2
  exit 2
fi

if ! command -v supabase >/dev/null 2>&1; then
  echo "ERROR: falta la CLI de Supabase instalada (no usar 'pnpm dlx supabase')." >&2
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
echo "OK — la base local tiene el seed demo. Para volver al de prod: supabase db reset"
