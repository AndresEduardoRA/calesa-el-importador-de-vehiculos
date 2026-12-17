#!/usr/bin/env bash
# =====================================================================
# rbac-smoke.sh — envoltorio de scripts/rbac-smoke.sql (RBAC Fase 0)
# =====================================================================
#
#   ./scripts/rbac-smoke.sh            regenera el baseline commiteado
#                                      (docs/rbac/baseline.csv y
#                                       docs/rbac/baseline-policies.sql)
#
#   ./scripts/rbac-smoke.sh --check    mide de nuevo contra un directorio
#                                      temporal y hace diff contra el
#                                      baseline. Sale 1 si algo cambió.
#                                      Este es el comando de las fases 1+.
#
# Conexión: usa `psql` si está en el PATH (con $DATABASE_URL o el default
# local de Supabase); si no, cae a `docker exec` sobre el contenedor
# supabase_db_*. Nunca toca un servidor remoto: si $DATABASE_URL apunta
# fuera de localhost, aborta.
#
# La base no se modifica: rbac-smoke.sql corre entero dentro de una
# transacción que termina en ROLLBACK. Este script además cuenta las
# filas de todas las tablas con RLS antes y después, FUERA de esa
# transacción, y falla si difieren.
# =====================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SQL_FILE="$REPO_ROOT/scripts/rbac-smoke.sql"
OUT_DIR="$REPO_ROOT/docs/rbac"
MODE="write"

[[ "${1:-}" == "--check" ]] && MODE="check"
[[ "${1:-}" == "--help" || "${1:-}" == "-h" ]] && { sed -n '2,25p' "$0"; exit 0; }

# 54342, no 54322: el puerto de la CLI para ESTE proyecto lleva offset +20
# (supabase/config.toml, project_id = "ip"). Con 54322 y `psql` en el PATH
# apuntaba al proyecto vecino (coramo); sin `psql` caía al `docker exec` de
# abajo y no se notaba. Mismo arreglo que leak-guardrails-smoke.sh.
# En un carril, el puerto de SU base (`.env.carril`, que exporta scripts/lib/carril.sh); en la principal, el 54342 de config.toml.
# shellcheck source=lib/carril.sh
source "$REPO_ROOT/scripts/lib/carril.sh"
DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:${SUPABASE_DB_PORT:-54342}/postgres}"

case "$DB_URL" in
  *@127.0.0.1:*|*@localhost:*|*@0.0.0.0:*) ;;
  *) echo "ERROR: rbac-smoke solo corre contra la base local. DATABASE_URL=$DB_URL" >&2; exit 2 ;;
esac

if command -v psql >/dev/null 2>&1; then
  psql_run() { psql "$DB_URL" -X -q "$@"; }
else
  source "$REPO_ROOT/scripts/db-container.sh"
  DB_CONTAINER="$(resolve_db_container)" || exit $?
  echo "→ sin psql en el PATH: uso el contenedor $DB_CONTAINER" >&2
  psql_run() { docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -X -q "$@"; }
fi

# ---------------------------------------------------------------------
# Antes de medir: ¿el entorno salió de un bootstrap sano? (scripts/env-guard.sql)
# Un smoke contra una base contaminada devuelve cientos de filas de «ruido» que
# no son del repo; mejor abortar acá, con la causa, que dejar una baseline o un
# diff que nadie sabe leer.
# ---------------------------------------------------------------------
if ! GUARD_OUT="$(psql_run -v ON_ERROR_STOP=1 < "$REPO_ROOT/scripts/env-guard.sql" 2>&1)"; then
  echo "$GUARD_OUT" | sed -E '/^CONTEXT:/d; s/^(psql:[^ ]+ )?ERROR:  //' >&2
  exit 2
fi

# ---------------------------------------------------------------------
# Huella de filas por tabla con RLS (sin DDL: query_to_xml cuenta sin
# necesitar plpgsql ni objetos temporales).
# ---------------------------------------------------------------------
ROWCOUNT_SQL="
select n.nspname || '.' || c.relname || '=' ||
       (xpath('/row/c/text()',
              query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname),
                           false, true, '')))[1]::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where c.relkind = 'r' and c.relrowsecurity and n.nspname in ('public','storage')
 order by 1;"

# ---------------------------------------------------------------------
# Volcado determinístico de pg_policies.
# ---------------------------------------------------------------------
POLICIES_SQL=$(cat <<'EOSQL'
select
  'CREATE POLICY ' || quote_ident(p.policyname) ||
  E'\n  ON ' || quote_ident(p.schemaname) || '.' || quote_ident(p.tablename) ||
  E'\n  AS ' || p.permissive ||
  E'\n  FOR ' || p.cmd ||
  E'\n  TO ' || array_to_string(p.roles, ', ') ||
  coalesce(E'\n  USING (' || p.qual || ')', '') ||
  coalesce(E'\n  WITH CHECK (' || p.with_check || ')', '') ||
  E';\n'
from pg_policies p
where p.schemaname in ('public','storage')
order by p.schemaname, p.tablename, p.policyname;
EOSQL
)

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [[ "$MODE" == "check" ]]; then TARGET="$TMP/out"; else TARGET="$OUT_DIR"; fi
mkdir -p "$TARGET"

# Las secuencias NO son transaccionales: nextval() no se revierte con el
# ROLLBACK. Las sondas que llegan a insertar (audit_logs dentro de
# change_vehicle_state, los hooks de notificación) consumen valores y dejan
# huecos de id. Es el único rastro que deja el smoke: no quedan filas ni
# cambia el schema, solo avanzan contadores. Se mide y se informa.
SEQ_SQL="
select schemaname || '.' || sequencename || '=' || coalesce(last_value::text, 'null')
  from pg_sequences
 where schemaname in ('public','storage','supabase_functions')
 order by 1;"

echo "→ contando filas (antes)…"
psql_run -t -A -c "$ROWCOUNT_SQL" > "$TMP/rows-before.txt"
psql_run -t -A -c "$SEQ_SQL"      > "$TMP/seq-before.txt"

# ---- 1. volcado de políticas -----------------------------------------
echo "→ volcando pg_policies…"
{
  echo "-- Baseline de políticas RLS — generado por scripts/rbac-smoke.sh"
  echo "-- NO editar a mano. Es el texto exacto que Postgres tiene compilado,"
  echo "-- y la fuente para revertir cualquier fase de docs/rbac/00-diseno-rbac.md."
  echo "-- Orden: schemaname, tablename, policyname (determinístico)."
  echo
  psql_run -t -A -c "
    select 'ALTER TABLE ' || quote_ident(n.nspname) || '.' || quote_ident(c.relname)
           || ' ENABLE ROW LEVEL SECURITY;'
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and c.relrowsecurity and n.nspname in ('public','storage')
     order by n.nspname, c.relname;"
  echo
  psql_run -t -A -c "$POLICIES_SQL"
} > "$TARGET/baseline-policies.sql"

# ---- 2. smoke --------------------------------------------------------
echo "→ corriendo rbac-smoke.sql…"
set +e
psql_run -v ON_ERROR_STOP=1 -f - < "$SQL_FILE" > "$TMP/stdout.txt" 2> "$TMP/stderr.txt"
PSQL_RC=$?
set -e
if [[ $PSQL_RC -ne 0 ]]; then
  echo "ERROR: rbac-smoke.sql falló (rc=$PSQL_RC)" >&2
  tail -30 "$TMP/stderr.txt" >&2
  exit 1
fi

# Cada línea del CSV sale como `NOTICE:  RBAC|<csv>`; se recorta el prefijo
# buscando el marcador, sin depender del formato exacto de psql.
awk 'index($0, "RBAC|") { print substr($0, index($0, "RBAC|") + 5) }' \
  "$TMP/stderr.txt" > "$TARGET/baseline.csv"

LINES=$(wc -l < "$TARGET/baseline.csv")
if [[ "$LINES" -lt 100 ]]; then
  echo "ERROR: el CSV salió con $LINES líneas; algo no corrió." >&2
  exit 1
fi

# ---- 3. cero residuo -------------------------------------------------
echo "→ contando filas (después)…"
psql_run -t -A -c "$ROWCOUNT_SQL" > "$TMP/rows-after.txt"
if ! diff -q "$TMP/rows-before.txt" "$TMP/rows-after.txt" >/dev/null; then
  echo "ERROR: la corrida dejó residuo en la base:" >&2
  diff "$TMP/rows-before.txt" "$TMP/rows-after.txt" >&2 || true
  exit 1
fi
echo "  ✓ cero residuo de filas ($(wc -l < "$TMP/rows-before.txt") tablas con RLS, conteos idénticos)"

psql_run -t -A -c "$SEQ_SQL" > "$TMP/seq-after.txt"
MOVED=$(diff "$TMP/seq-before.txt" "$TMP/seq-after.txt" | grep -c '^>' || true)
if [[ "$MOVED" -gt 0 ]]; then
  echo "  · $MOVED secuencia(s) avanzaron (nextval no es transaccional; solo deja huecos de id):"
  diff "$TMP/seq-before.txt" "$TMP/seq-after.txt" | grep '^[<>]' | paste - - 2>/dev/null || true
fi

# ---- 4. asserts ------------------------------------------------------
# Un assert en FAIL NO hace fallar el script: la Fase 0 registra la
# realidad, incluidos los agujeros conocidos (ver docs/rbac/README.md
# §Asserts que hoy fallan). Lo que tiene que quedar en verde es el
# --check: que el resultado no CAMBIE sin que alguien lo decida.
FAILED=$(grep -c '^assert,.*,FAIL,' "$TARGET/baseline.csv" || true)
MISMATCH=$(grep -c '^role_gate_drift,.*,MISMATCH,' "$TARGET/baseline.csv" || true)
echo "  ✓ $LINES líneas de CSV · asserts en FAIL=$FAILED · ROLE_GATE MISMATCH=$MISMATCH"
grep '^assert,' "$TARGET/baseline.csv" || true

# ---- 5. modo check ---------------------------------------------------
if [[ "$MODE" == "check" ]]; then
  RC=0
  for f in baseline.csv baseline-policies.sql; do
    if [[ ! -f "$OUT_DIR/$f" ]]; then
      echo "ERROR: no existe $OUT_DIR/$f — corré primero ./scripts/rbac-smoke.sh" >&2
      RC=1; continue
    fi
    if diff -u "$OUT_DIR/$f" "$TARGET/$f" > "$TMP/$f.diff"; then
      echo "  ✓ $f idéntico al baseline"
    else
      echo "  ✗ $f DIFIERE del baseline:"
      cat "$TMP/$f.diff"
      RC=1
    fi
  done
  exit $RC
fi

echo "→ escrito: docs/rbac/baseline.csv · docs/rbac/baseline-policies.sql"
