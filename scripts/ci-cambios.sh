#!/usr/bin/env bash
# Decide qué jobs pesados de CI corren (`.github/workflows/ci.yml`, job `cambios`). Imprime dos líneas para $GITHUB_OUTPUT:
#
#   base=true|false   el job `base` (tipos y foto del catálogo sin diff, verify:leaks, rbac-smoke): el cambio toca supabase/,
#                     src/types/, test/sql-parity/, los scripts que esos pasos corren, el CI o las dependencias
#   e2e=true|false    el e2e en bloques: el cambio toca código, base, e2e, scripts o la configuración que los mueve, y el evento lo
#                     pide (pull_request, merge_group y workflow_dispatch; no push a main, que ya pasó por la cola)
#
# Entradas (variables): EVENTO (push | pull_request | merge_group | workflow_dispatch), ANTES (`github.event.before`), BASE_PR
# (`github.event.pull_request.base.sha`) y DESPUES (por defecto HEAD). La razón va a stderr, para el log del job.
#
# `merge_group` (la cola de integración) no trae la base del PR: el grupo integra con squash, así que lo que trae el PR es
# DESPUES^1...DESPUES y se decide lo mismo que pidió el PR.
#
# Ante la duda corre todo: sin commit de comparación (push de una rama nueva, `before` en ceros), con un commit que el clon no
# tiene (un clon superficial: el job pide `fetch-depth: 0`; un push forzado) o si `git diff` falla. Un `.md` no cuenta como código
# (salvo en `scripts/` y `.github/`, que el código lee al correr). Viene de calesa-app; se prueba en `scripts/ci-cambios.test.ts`.
set -uo pipefail

PATRON_E2E='^(src/|supabase/|e2e/|scripts/|\.github/|public/|package\.json$|pnpm-lock\.yaml$|playwright\.config\.ts$|next\.config\.ts$|tsconfig\.json$|\.proyecto/)'
PATRON_BASE='^(supabase/|src/types/|test/sql-parity/|scripts/(rbac-smoke|leak-guardrails-smoke|env-guard|gen-sql-snapshot|db-container|candado|demo-seed-files)\.|scripts/lib/|docs/rbac/|\.github/|package\.json$|pnpm-lock\.yaml$)'
PATRON_DOCUMENTO='\.md$'
PATRON_LEIDO_AL_CORRER='^(scripts|\.github)/'
CEROS=0000000000000000000000000000000000000000
EVENTO="${EVENTO:-}"

# salir <base> <e2e-si-el-evento-lo-pide> <motivo>
salir() {
  local base="$1" e2e="$2" motivo="$3"
  if [ "$EVENTO" = push ]; then e2e=false; fi
  echo "base=$base"
  echo "e2e=$e2e"
  echo "cambios: base=$base e2e=$e2e ($motivo)" >&2
  exit 0
}

# Los archivos de la lista que calzan con el patrón y no son un `.md` que el código no lee.
de_codigo() {
  local codigo leidos
  codigo=$(grep -E "$1" <<<"$2" | grep -vE "$PATRON_DOCUMENTO" || true)
  leidos=$(grep -E "$1" <<<"$2" | grep -E "$PATRON_DOCUMENTO" | grep -E "$PATRON_LEIDO_AL_CORRER" || true)
  if [ -n "$codigo$leidos" ]; then echo true; else echo false; fi
}

case "$EVENTO" in
  push) desde="${ANTES:-}" ;;
  pull_request) desde="${BASE_PR:-}" ;;
  merge_group) desde=$(git rev-parse -q --verify "${DESPUES:-HEAD}^1" 2>/dev/null) ;;
  *) salir true true "evento «${EVENTO:-ninguno}»: corre todo" ;;
esac
hasta="${DESPUES:-HEAD}"

if [ -z "$desde" ] || [ "$desde" = "$CEROS" ]; then
  salir true true "sin commit de comparación"
fi
if ! git cat-file -e "${desde}^{commit}" 2>/dev/null; then
  salir true true "el clon no tiene ${desde:0:12} (¿superficial o push forzado?)"
fi
if ! archivos=$(git diff --name-only --no-renames "${desde}...${hasta}" 2>/dev/null); then
  salir true true "git diff ${desde:0:12}...${hasta} falló"
fi

base=$(de_codigo "$PATRON_BASE" "$archivos")
e2e=$(de_codigo "$PATRON_E2E" "$archivos")
salir "$base" "$e2e" "$(grep -c . <<<"$archivos" || true) archivos tocados"
