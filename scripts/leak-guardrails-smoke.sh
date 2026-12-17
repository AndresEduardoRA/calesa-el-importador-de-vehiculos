#!/usr/bin/env bash
# =====================================================================
# leak-guardrails-smoke.sh — envoltorio de scripts/leak-guardrails-smoke.sql
# =====================================================================
#
#   ./scripts/leak-guardrails-smoke.sh
#
# Verifica que las cuatro fugas cerradas por F1/F2/F3/F5
# (docs/DECISIONES.md "Cierre de F1, F2, F3
# y F5") sigan cerradas, que la escalada de las fichas de chat (bloque
# CHAT, incidente del 2026-09-04) siga cerrada, y que el buscador global
# (bloque BG) no devuelva de mas: ninguna fila fuera del alcance del que busca, ninguna columna
# interna en la firma de sus RPC, ningun contador. A diferencia de rbac-smoke.sh no hay baseline
# que regenerar ni diff que leer: son aserciones fijas sobre un
# comportamiento que no debería cambiar nunca. Sale 1 y ruidoso si
# alguna falla.
#
# Conexión: mismo criterio que rbac-smoke.sh — usa `psql` si está en el
# PATH (con $DATABASE_URL o el default local de Supabase); si no, cae a
# `docker exec` sobre el contenedor supabase_db_*. Nunca toca un
# servidor remoto: si $DATABASE_URL apunta fuera de localhost, aborta.
#
# La base no se modifica: leak-guardrails-smoke.sql corre entero dentro
# de una transacción que este wrapper envuelve en BEGIN/ROLLBACK.
# =====================================================================
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SQL_FILE="$REPO_ROOT/scripts/leak-guardrails-smoke.sql"

# 54342, no 54322: el puerto de la CLI de Supabase para ESTE proyecto lleva
# offset +20 (supabase/config.toml, project_id = "ip") porque la maquina
# comparte con otro stack local. Con 54322 apuntaba al proyecto vecino; solo
# no se notaba porque sin `psql` en el PATH cae al `docker exec` de abajo.
# En un carril, el puerto de SU base (`.env.carril`, que exporta scripts/lib/carril.sh); en la principal, el 54342 de config.toml.
# shellcheck source=lib/carril.sh
source "$REPO_ROOT/scripts/lib/carril.sh"
DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:${SUPABASE_DB_PORT:-54342}/postgres}"

case "$DB_URL" in
  *@127.0.0.1:*|*@localhost:*|*@0.0.0.0:*) ;;
  *) echo "ERROR: leak-guardrails-smoke solo corre contra la base local. DATABASE_URL=$DB_URL" >&2; exit 2 ;;
esac

if command -v psql >/dev/null 2>&1; then
  run_sql() { psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f "$1" 2>&1; }
else
  source "$REPO_ROOT/scripts/db-container.sh"
  DB_CONTAINER="$(resolve_db_container)" || exit $?
  echo "→ sin psql en el PATH: uso el contenedor $DB_CONTAINER" >&2
  run_sql() { docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -X -v ON_ERROR_STOP=1 -f - < "$1" 2>&1; }
fi

# Antes de medir: ¿el entorno salió de un bootstrap sano? (scripts/env-guard.sql)
# Una base contaminada hace fallar el assert WEB por el entorno y no por el repo.
if ! GUARD_OUT="$(run_sql "$REPO_ROOT/scripts/env-guard.sql")"; then
  echo "$GUARD_OUT" | sed -E '/^CONTEXT:/d; s/^(psql:[^ ]+ )?ERROR:  //' >&2
  exit 2
fi

echo "leak-guardrails-smoke: verificando F1/F2/F3/F5 + buscador global (BG) + fichas de chat (CHAT) contra la base local..."
echo

WRAPPED="$(mktemp)"
trap 'rm -f "$WRAPPED"' EXIT
{
  echo 'begin;'
  cat "$SQL_FILE"
  echo 'rollback;'
} > "$WRAPPED"

RESULT="$(run_sql "$WRAPPED")"
STATUS=$?

echo "$RESULT" | grep -E 'NOTICE:  LEAK\|' | sed -E 's/^NOTICE:  LEAK\|(PASS|FAIL)\|([^|]+)\|(.*)$/  [\1] \2 — \3/'

if [[ $STATUS -ne 0 ]]; then
  echo
  echo "ERROR: leak-guardrails-smoke.sql no corrió limpio (error de SQL, no de assert):" >&2
  echo "$RESULT" | grep -v 'LEAK|' >&2
  exit 2
fi

TOTAL_PASS="$(echo "$RESULT" | grep -c 'LEAK|PASS|' || true)"
TOTAL_FAIL="$(echo "$RESULT" | grep -c 'LEAK|FAIL|' || true)"

echo
echo "$TOTAL_PASS OK · $TOTAL_FAIL FAIL"

if [[ "$TOTAL_FAIL" -gt 0 ]]; then
  echo
  echo "FALLÓ leak-guardrails-smoke: se reabrió una fuga cerrada (F1/F2/F3/F5), el buscador global (BG) empezó a devolver de más, o una ficha de chat volvió a conceder acceso (CHAT)." >&2
  exit 1
fi

if [[ "$TOTAL_PASS" -eq 0 ]]; then
  echo "ERROR: ningún assert corrió — revisar leak-guardrails-smoke.sql." >&2
  exit 2
fi

echo "OK — las fugas siguen cerradas, el buscador global no devuelve de más y una ficha de chat no concede acceso a lo que su remitente no veía."
