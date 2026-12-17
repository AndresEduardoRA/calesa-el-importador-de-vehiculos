#!/usr/bin/env bash
# Repara el repo de git tras un corte (reinicio, corte de luz) que dejó objetos a medias (scripts/orquestador/README.md › «Tras un reinicio»).
#
#   bash scripts/orquestador/reparar-git.sh <repo> <estado> [--forzar]
#
# <repo> es la principal; <estado> es `.orquestador/estado` (adonde se aparta un commit-graph roto). Sin `--forzar` empieza mirando si el
# repo está sano (`git fsck --connectivity-only --no-dangling` y `git commit-graph verify`) y, si lo está, no hace nada y no dice nada.
# Con `--forzar` (alguna tarea quedó «su proceso ya no está») hace las comprobaciones aunque el fsck salga limpio.
#
# Las reparaciones, en este orden (cada una idempotente, cada una con su línea en la salida):
#   1. objetos sueltos vacíos (`.git/objects/xx/…` de 0 bytes): se borran.
#   2. una rama local cuya punta no existe o está incompleta: va a la entrada más reciente de su reflog cuyo commit está completo; si
#      ninguna, a `origin/<rama>`; si tampoco, queda dicha como trabada y las demás siguen.
#   3. el commit-graph con errores: se aparta a `<estado>/.commit-graph-roto-<fecha>/` y se reescribe con `--reachable`.
#   4. las entradas de reflog que apuntan a commits que no están (`git fsck` las cuenta como error): se quitan sólo ésas
#      (`git reflog expire --stale-fix`, sin vencer nada por la edad).
#   5. el índice de un worktree con punteros rotos: `git read-tree HEAD` y vuelve a stage lo que difería del HEAD en el árbol de trabajo.
# No toca el remoto, no hace `gc` ni `prune`, no borra ramas ni worktrees. Un worktree que ya no existe se salta.
#
# Salida (una línea por hecho, en stdout): `reparado: <qué>`, `trabada: <rama>: <motivo>` y `fallo: <qué no pudo>`. Sale 0 siempre que
# haya corrido (2 si faltan argumentos). El tope de tiempo lo pone quien lo llama (`timeout`): lo dicho hasta entonces ya salió.
set -uo pipefail
export LC_ALL=C LANG=C # los mensajes de git no se leen, pero que no cambien con el idioma de la máquina

REPO=${1:-}
EST=${2:-}
FORZAR=no
[ "${3:-}" = --forzar ] && FORZAR=si
{ [ -n "$REPO" ] && [ -n "$EST" ]; } || { echo "uso: reparar-git.sh <repo> <estado> [--forzar]" >&2; exit 2; }
GITDIR=$(git -C "$REPO" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || { echo "fallo: $REPO no es un repo de git"; exit 0; }

g() { git -C "$REPO" "$@"; }
dice() { printf '%s\n' "$*"; }

# --------------------------------------------------------------------------------------------------------------------- ¿está sano?
sano() {
  g fsck --connectivity-only --no-dangling >/dev/null 2>&1 || return 1
  g commit-graph verify >/dev/null 2>&1
}
if [ "$FORZAR" = no ] && sano; then exit 0; fi

# -------------------------------------------------------------------------------------------------- 1. objetos sueltos vacíos
reparar_vacios() {
  local f n=0 ids=""
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    rm -f -- "$f" || continue
    n=$((n + 1))
    [ "$n" -le 5 ] && ids="$ids $(basename "$(dirname "$f")")$(basename "$f")"
  done < <(find "$GITDIR/objects" -mindepth 2 -maxdepth 2 -type f -empty 2>/dev/null)
  [ "$n" -eq 0 ] || dice "reparado: borré $n objeto(s) suelto(s) vacío(s) de .git/objects (${ids# }$([ "$n" -gt 5 ] && echo ' …'))"
}

# -------------------------------------------------------------------------------------------------------- 2. puntas de ramas
# Las puntas de lo remoto y las etiquetas que existen: lo que una rama puede dar por completo al revisar sus objetos (`^<id>` por línea).
puntas_de_base() {
  g for-each-ref --format='%(objectname)' refs/remotes refs/tags 2>/dev/null | sort -u |
    g cat-file --batch-check 2>/dev/null | awk '$2 != "missing" && $2 != "" {print "^" $1}'
}

# El commit existe y todo lo que cuelga de él (sin lo que ya tiene lo remoto) también. Sin el commit-graph: es lo que miente.
commit_completo() { # id
  g cat-file -e "$1^{commit}" 2>/dev/null || return 1
  { printf '%s\n' "$1"; printf '%s\n' "$BASE"; } | g -c core.commitGraph=false rev-list --objects --stdin >/dev/null 2>&1
}

# Los ids del reflog de una rama, el más nuevo primero, sin repetir: se lee el archivo (git reflog tropieza con el commit que falta).
reflog_de() { # rama
  local f="$GITDIR/logs/refs/heads/$1"
  [ -f "$f" ] || return 0
  awk '{print $2}' "$f" | tac | awk '$0 ~ /^[0-9a-f]+$/ && $0 !~ /^0+$/ && !visto[$0]++'
}

reparar_ramas() {
  local ref rama punta c destino de
  BASE=$(puntas_de_base)
  while read -r ref punta; do
    [ -n "$ref" ] || continue
    rama=${ref#refs/heads/}
    commit_completo "$punta" && continue
    destino="" de=""
    while read -r c; do
      [ -n "$c" ] || continue
      if commit_completo "$c"; then destino=$c de="su reflog"; break; fi
    done < <(reflog_de "$rama")
    if [ -z "$destino" ]; then
      c=$(g rev-parse -q --verify "refs/remotes/origin/$rama" 2>/dev/null) || c=""
      if [ -n "$c" ] && commit_completo "$c"; then destino=$c de="origin/$rama"; fi
    fi
    if [ -z "$destino" ]; then
      dice "trabada: $rama: su punta (${punta:0:8}) no existe y ni su reflog ni origin/$rama tienen un commit completo"
      continue
    fi
    if g update-ref -m "reparar-git: la punta ${punta:0:8} no existía" "$ref" "$destino"; then
      dice "reparado: la rama $rama apuntaba a ${punta:0:8}, que no está en disco; vuelve a ${destino:0:8} (de $de)"
    else
      dice "fallo: no pude mover $rama a ${destino:0:8}"
    fi
  done < <(g for-each-ref --format='%(refname) %(objectname)' refs/heads 2>/dev/null)
}

# ------------------------------------------------------------------------------------------------------------ 3. commit-graph
reparar_commit_graph() {
  local fecha apartado
  g commit-graph verify >/dev/null 2>&1 && return 0
  fecha=$(date +%F-%H%M%S)
  apartado="$EST/.commit-graph-roto-$fecha"
  while [ -e "$apartado" ]; do apartado="$apartado-b"; done
  mkdir -p "$apartado" || { dice "fallo: no pude crear $apartado"; return 0; }
  [ -e "$GITDIR/objects/info/commit-graph" ] && mv "$GITDIR/objects/info/commit-graph" "$apartado/"
  [ -d "$GITDIR/objects/info/commit-graphs" ] && mv "$GITDIR/objects/info/commit-graphs" "$apartado/"
  if g commit-graph write --reachable >/dev/null 2>&1; then
    dice "reparado: el commit-graph tenía errores; lo aparté a ${apartado#"$EST/"} y lo reescribí con --reachable"
  else
    dice "fallo: aparté el commit-graph roto a ${apartado#"$EST/"} pero no pude reescribirlo (git sigue sin él, más lento)"
  fi
}

# ------------------------------------------------------------------------------------------------------------------- 4. reflogs
lineas_de_reflog() { find "$GITDIR/logs" "$GITDIR/worktrees" -path '*logs*' -type f -print0 2>/dev/null | xargs -0 -r cat 2>/dev/null | wc -l; }

reparar_reflogs() {
  local antes despues
  antes=$(lineas_de_reflog)
  g reflog expire --stale-fix --expire=never --expire-unreachable=never --all >/dev/null 2>&1 || { dice "fallo: no pude revisar los reflogs"; return 0; }
  despues=$(lineas_de_reflog)
  [ "$antes" -le "$despues" ] || dice "reparado: quité $((antes - despues)) entrada(s) de reflog que apuntaban a commits que no están"
}

# ----------------------------------------------------------------------------------------------------- 5. índice de un worktree
# Un índice cuyos blobs o árboles ya no están hace fallar `write-tree` («invalid object», «invalid sha1 pointer in cache-tree»).
indice_roto() { git -C "$1" write-tree >/dev/null 2>&1 && return 1 || return 0; }

reparar_indices() {
  local linea wt
  while IFS= read -r linea; do
    case "$linea" in worktree\ *) ;; *) continue ;; esac
    wt=${linea#worktree }
    [ -d "$wt" ] || continue # el worktree ya no existe: se salta
    git -C "$wt" rev-parse -q --verify 'HEAD^{commit}' >/dev/null 2>&1 || continue # sin HEAD sano no hay a qué volver (lo dice la rama)
    indice_roto "$wt" || continue
    if git -C "$wt" read-tree HEAD >/dev/null 2>&1 && git -C "$wt" add -A >/dev/null 2>&1; then
      dice "reparado: el índice de $(basename "$wt") apuntaba a objetos que no están; read-tree HEAD y vuelto a stage lo que difería en el árbol de trabajo"
    else
      dice "fallo: no pude rehacer el índice de $(basename "$wt")"
    fi
  done < <(g worktree list --porcelain 2>/dev/null)
}

reparar_vacios
reparar_ramas
reparar_commit_graph
reparar_reflogs
reparar_indices
exit 0
