#!/usr/bin/env bash
# =====================================================================
# verify-demo.sh — corre los siete verify:* que necesitan datos demo
# =====================================================================
#
#   pnpm verify:demo               los siete, en orden, y deja la base como estaba
#   KEEP_DEMO=1 pnpm verify:demo   idem, pero NO vuelve al seed de prod al final
#                                  (para depurar uno solo: pnpm verify:inbox, etc.)
#
# Qué hace:
#   1. `supabase db reset --sql-paths <supabase/seed-demo/*>`: migraciones + el
#      seed demo (el de antes de 878ec7ec: 70 vehículos, 60 leads, 53
#      cotizaciones, chat, agenda…). NO pasa por el seed de prod: el demo parte
#      de «sólo migraciones», que es lo que asumen sus INSERT (por ejemplo, no
#      trunca quote_formula_versions porque las arma él desde app_settings).
#   2. Corre verify:leaks, customs-tax, chat-visibility, document-tasks, inbox,
#      chain-scale y formulas, SIN cortar al primer fallo, y resume.
#   3. `supabase db reset` normal: la base local vuelve al seed de prod, sin demo.
#
# Por qué existe (docs/DECISIONES.md, 2026-10-07): esos siete scripts nombran
# filas demo por UUID (`c0000000-…`, `d0000000-…`…) o toman «la primera fila», y
# supabase/seed/ ya no tiene datos operativos. El demo vive aparte en
# supabase/seed-demo/ y sólo lo carga este script; `supabase db reset` a secas no
# lo toca (no está en [db.seed].sql_paths de config.toml).
#
# Guardas: usa la CLI fijada del repo, nunca `pnpm dlx supabase` (.claude/rules/migraciones.md,
# «Supabase local»), y corre sólo en un carril: la base de la principal es
# de la persona y no se resetea.
# =====================================================================
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# Sólo en un carril (su stack, su base): la base de la principal es de la persona y no se resetea (docs/DECISIONES.md, 2026-12-17).
# shellcheck source=lib/carril.sh
source "$REPO_ROOT/scripts/lib/carril.sh"
exigir_carril "verify:demo"

# La CLI fijada en package.json (2.109.1), nunca la global ni `pnpm dlx supabase`: otra versión deja a `anon` con privilegios que
# las migraciones no pretenden (.claude/rules/migraciones.md, «Supabase local»).
supabase() { "$REPO_ROOT/node_modules/.bin/supabase" "$@"; }
if [[ ! -x "$REPO_ROOT/node_modules/.bin/supabase" ]]; then
  echo "ERROR: falta la CLI de Supabase del repo (node_modules/.bin/supabase): correr pnpm install." >&2
  exit 2
fi

# Lista de los nueve archivos demo (compartida con db-reset-demo.sh).
source "$REPO_ROOT/scripts/demo-seed-files.sh"

# Los siete, en el orden de package.json.
CHECKS=(leaks customs-tax chat-visibility document-tasks inbox chain-scale formulas)

restore_prod_seed() {
  if [[ "${KEEP_DEMO:-}" == "1" ]]; then
    echo
    echo "KEEP_DEMO=1: la base queda con el seed DEMO. Volver al de prod: pnpm db:reset"
    return
  fi
  echo
  echo "== volviendo al seed de prod (supabase db reset) =="
  if ! supabase db reset >/dev/null 2>&1; then
    echo "ERROR: el reset final falló; la base puede seguir con el demo. Correr: pnpm db:reset" >&2
  fi
}
trap restore_prod_seed EXIT

echo "== cargando el seed demo (supabase db reset --sql-paths …) =="
if ! supabase db reset "${SQL_PATH_FLAGS[@]}" >/dev/null 2>&1; then
  echo "ERROR: el reset con el seed demo falló. Si un INSERT de supabase/seed-demo/ choca con el" >&2
  echo "       esquema (columna nueva NOT NULL, columna borrada), correr a mano para ver el SQL:" >&2
  echo "       supabase db reset ${SQL_PATH_FLAGS[*]}" >&2
  exit 2
fi

FAILED=()
for c in "${CHECKS[@]}"; do
  echo
  echo "== verify:$c =="
  if ! pnpm -s "verify:$c"; then
    FAILED+=("$c")
  fi
done

echo
echo "== resumen =="
if [[ ${#FAILED[@]} -gt 0 ]]; then
  echo "FALLARON ${#FAILED[@]} de ${#CHECKS[@]}: ${FAILED[*]}" >&2
  exit 1
fi
echo "OK — los ${#CHECKS[@]} verify:* pasan sobre el seed demo."
