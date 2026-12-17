#!/usr/bin/env bash
# La verificación entera de una sesión (docs/FLUJO.md › «Qué se verifica y dónde»): `pnpm lint`, `pnpm typecheck`, `pnpm test` y
# `bash scripts/mapa.sh --check`, los cuatro en paralelo, con la salida de cada uno en `$TMPDIR` y una línea de resumen por comando (y
# las últimas líneas del que cayó). Si la rama toca algún `.sh` (lo que agrega o cambia contra origin/main, más lo sin commitear), corre
# también `shellcheck` sobre esos archivos, con el `.shellcheckrc` del repo, como el paso del Nivel 1 del CI; sin `.sh` tocado no aparece.
# Si pasan todos, recuerda el árbol verificado (lo commiteado más lo que haya sin commitear; lo
# ignorado no cuenta) en `verificado-<rama>` dentro del `.git` del worktree: con el mismo árbol dice «ya verificado» y sale en 0 sin
# correr nada; si cambió un archivo, corre otra vez. Un comando que cae no guarda el árbol (y borra el guardado).
#
#   bash scripts/flujo/verificar.sh            una vez, al final, en segundo plano
#   bash scripts/flujo/verificar.sh --forzar   lo corre igual aunque el árbol sea el verificado
#
# `shellcheck` se busca en el PATH y, si no está, en /home/linuxbrew/.linuxbrew/bin (`VERIFICAR_BREW_BIN` cambia esa carpeta). Si
# falta y la rama toca un `.sh`, esa línea cae diciendo «falta shellcheck»: no se instala nada.
#
# El CI sigue siendo la autoridad: corre todo, sin mirar este recuerdo. Sale con 0 si todo pasó (o ya estaba verificado) y con 1 si
# cayó algo. Se ubica por la carpeta del propio guion.
set -uo pipefail

FORZAR=0
case "${1:-}" in
  '') ;;
  --forzar) FORZAR=1 ;;
  *) echo "uso: bash scripts/flujo/verificar.sh [--forzar]" >&2; exit 2 ;;
esac

cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)" || exit 2

# El árbol de lo que hay ahora: un índice temporal con HEAD más todo lo no ignorado, sin tocar el índice de verdad.
arbol() {
  local tmp idx tree
  tmp=$(mktemp -d) || return 1
  idx="$tmp/index"
  tree=$(GIT_INDEX_FILE="$idx" git read-tree HEAD 2>/dev/null && GIT_INDEX_FILE="$idx" git add -A >/dev/null 2>&1 && GIT_INDEX_FILE="$idx" git write-tree 2>/dev/null)
  rm -rf "$tmp"
  [ -n "$tree" ] || return 1
  echo "$tree"
}

RAMA=$(git symbolic-ref --quiet --short HEAD || echo 'HEAD-suelto')
MEMORIA=$(git rev-parse --git-path "verificado-${RAMA//\//-}")
ARBOL=$(arbol) || ARBOL=""

if [ "$FORZAR" = 0 ] && [ -n "$ARBOL" ] && [ -f "$MEMORIA" ] && [ "$(cat "$MEMORIA")" = "$ARBOL" ]; then
  echo "✓ ya verificado (árbol ${ARBOL:0:10}): nada cambió desde la última vez que pasó todo; --forzar lo corre igual"
  exit 0
fi

# Contra qué se compara la rama: origin/main tal como está en esta copia (sin traer); si nunca se trajo, main; si no hay ninguno, sólo
# lo sin commitear. Se dice en la línea de shellcheck.
BASE=""
for ref in origin/main main; do
  if git rev-parse --verify -q "$ref^{commit}" >/dev/null; then BASE=$ref; break; fi
done

# Los `.sh` que la rama toca: agregados o cambiados contra BASE, más lo sin commitear y lo nuevo sin agregar. Lo borrado no se pasa, y
# un nombre con espacios va intacto (todo con NUL).
SH=()
while IFS= read -r -d '' f; do
  [ -f "$f" ] && SH+=("$f")
done < <(
  {
    [ -n "$BASE" ] && git diff -z --name-only --diff-filter=d "$BASE...HEAD" -- '*.sh'
    git diff -z --name-only --diff-filter=d HEAD -- '*.sh'
    git ls-files -z --others --exclude-standard -- '*.sh'
  } | sort -zu
)

BREW_BIN="${VERIFICAR_BREW_BIN:-/home/linuxbrew/.linuxbrew/bin}"
SHELLCHECK=""
if command -v shellcheck >/dev/null 2>&1; then
  SHELLCHECK=$(command -v shellcheck)
elif [ -x "$BREW_BIN/shellcheck" ]; then
  SHELLCHECK="$BREW_BIN/shellcheck"
fi

SALIDA=$(mktemp -d "${TMPDIR:-/tmp}/verificar-XXXXXX") || exit 2
NOMBRES=(lint typecheck test mapa)
ORDEN=("pnpm lint" "pnpm typecheck" "pnpm test" "bash scripts/mapa.sh --check")

if [ "${#SH[@]}" -gt 0 ]; then
  NOMBRES+=(shellcheck)
  ORDEN+=("shellcheck ${#SH[@]} .sh")
  case "$BASE" in
    origin/main) echo "· shellcheck: ${#SH[@]} .sh tocados contra origin/main de tu última búsqueda (git fetch si importa)" ;;
    main) echo "· shellcheck: ${#SH[@]} .sh tocados contra main (no hay origin/main)" ;;
    *) echo "· shellcheck: ${#SH[@]} .sh tocados (no hay origin/main ni main: sólo lo sin commitear)" ;;
  esac
fi

correr_shellcheck() {
  if [ -z "$SHELLCHECK" ]; then
    echo "falta shellcheck (el CI lo corre)"
    return 1
  fi
  "$SHELLCHECK" -- "${SH[@]}"
}

for i in "${!NOMBRES[@]}"; do
  (
    inicio=$SECONDS
    if [ "${NOMBRES[$i]}" = shellcheck ]; then
      correr_shellcheck >"$SALIDA/shellcheck.log" 2>&1
    else
      # shellcheck disable=SC2086 # cada comando es palabras sueltas a propósito
      ${ORDEN[$i]} >"$SALIDA/${NOMBRES[$i]}.log" 2>&1
    fi
    echo "$? $((SECONDS - inicio))" >"$SALIDA/${NOMBRES[$i]}.fin"
  ) &
done
wait

CAIDOS=0
for i in "${!NOMBRES[@]}"; do
  n=${NOMBRES[$i]}
  read -r codigo segundos <"$SALIDA/$n.fin" 2>/dev/null || { codigo=1; segundos=0; }
  if [ "$codigo" = 0 ]; then
    echo "✓ ${ORDEN[$i]} (${segundos} s)"
  else
    CAIDOS=$((CAIDOS + 1))
    echo "✗ ${ORDEN[$i]}: salió con $codigo (${segundos} s); salida completa en $SALIDA/$n.log"
    tail -n 15 "$SALIDA/$n.log" | sed 's/^/    /'
  fi
done

if [ "$CAIDOS" != 0 ]; then
  rm -f "$MEMORIA"
  echo "✗ cayeron $CAIDOS de ${#NOMBRES[@]}: arréglalos y vuelve a correr el guion (no se guardó el árbol)"
  exit 1
fi

[ -n "$ARBOL" ] && echo "$ARBOL" >"$MEMORIA"
echo "✓ todo verificado (árbol ${ARBOL:0:10})"
