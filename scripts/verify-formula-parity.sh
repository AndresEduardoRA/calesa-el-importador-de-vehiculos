#!/usr/bin/env bash
# =====================================================================
# verify-formula-parity.sh — envoltorio de scripts/verify-formula-parity.ts
# =====================================================================
#
#   ./scripts/verify-formula-parity.sh --baseline
#       Congela scripts/.formula-baseline.json con el cálculo de TODAS las
#       cotizaciones guardadas más una rejilla sintética. Se corre ANTES de
#       tocar los motores; si no, no hay contra qué comparar.
#
#   ./scripts/verify-formula-parity.sh            (o --check)
#       Recalcula por el camino nuevo (params de quote_formula_versions) y
#       diffea contra el baseline. Sale 1 si algún número se movió.
#
# La base NO se modifica: el script solo hace SELECT.
#
# TypeScript sin dependencias nuevas: `jiti` ya está en node_modules (llega
# con eslint) y resuelve el alias `@/` por JITI_ALIAS. No hace falta tsx ni
# ts-node.
# =====================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

JITI="$REPO_ROOT/node_modules/.bin/jiti"
if [[ ! -x "$JITI" ]]; then
  echo "ERROR: falta $JITI — corré 'pnpm install'." >&2
  exit 2
fi

if [[ -z "${DB_CONTAINER:-}" ]]; then
  DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep '^supabase_db_ip$' || true)"
  if [[ -z "$DB_CONTAINER" ]]; then
    DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep '^supabase_db_' | head -1 || true)"
  fi
fi
if [[ -z "$DB_CONTAINER" ]]; then
  echo "ERROR: no hay un contenedor supabase_db_* corriendo." >&2
  echo "       Arrancá la base con: pnpm dlx supabase start" >&2
  exit 2
fi

export DB_CONTAINER
export JITI_ALIAS="{\"@\":\"$REPO_ROOT/src\"}"

exec "$JITI" "$REPO_ROOT/scripts/verify-formula-parity.ts" "${1:---check}"
