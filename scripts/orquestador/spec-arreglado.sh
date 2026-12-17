# shellcheck shell=bash
# Un PR que cae en un spec que no toca no gasta arreglos mientras otro PR de la cola arregla ese mismo spec (README.md › «Un spec que otro PR
# arregla»). Dos pasos:
#   1. `a_ci_rojo`: el rojo del CI de un PR va a una sesión de arreglo (`a_arreglar`); antes, `guardar_specs_ajenos` anota, por tarea, los
#      specs `<archivo>:<línea>` que cayeron en los bloques de e2e y que la rama no toca (`specs_ajenos`), la punta del PR en que
#      cayeron (`specs_ajenos_sha`) y si además cayó algo propio (`specs_ajenos_propio`: un job que no es un bloque de e2e, un spec que la
#      rama toca o un bloque sin spec a la vista).
#   2. `al_dia_por_spec_arreglado` (desde `integrada`): al integrarse un PR de la cola que modifica el archivo de uno de esos specs, cada
#      tarea que lo tenía en su lista, sin nada propio caído, esperando CI o por arreglar (no corriendo: la sesión trae main) y con su
#      worktree limpio en la punta que cayó, se pone al día con main sin sesión (`ajeno_al_dia`, ajeno-de-main.sh) y vuelve a esperar al
#      CI; el arreglo que había sumado el rojo se resta. Si no se puede, o cayó algo propio, sigue el camino de siempre.
# Lo carga orquestador.sh con `source`; usa sus `WTS`, `log`, `est_get`, `est_set`, `est_del`, `num`, `ids`, `estado_de`, `ghr`,
# `comentar`, `a_arreglar` y `motivo_ci`, y `jobs_caidos`, `log_del_job`, `ES_JOB_DE_E2E` (sin-sesion.sh) y `ajeno_al_dia`,
# `AJENO_VENTANA_S` (ajeno-de-main.sh).

# `<archivo>.spec.ts:<línea>` tal como lo nombra el log de Playwright (`e2e/x.spec.ts:80:5` → `e2e/x.spec.ts:80`).
SPEC_CAIDO_FORMA='e2e/[A-Za-z0-9_./-]+\.spec\.ts:[0-9]+'

specs_ajenos_olvidar() { local k; for k in specs_ajenos specs_ajenos_sha specs_ajenos_propio; do est_del "$1" "$k"; done; }

# id pr json-del-pr → anota los specs ajenos caídos (arriba). Siempre 0; sin lista, la tarea no queda con ninguna.
guardar_specs_ajenos() {
  local id=$1 pr=$2 j=$3 caidos nombre job run texto propios="" specs="" propio="" hallados s
  specs_ajenos_olvidar "$id"
  caidos=$(jobs_caidos "$j")
  [ -n "$caidos" ] || return 0
  while IFS=$'\t' read -r nombre job run; do
    if [ -z "$run" ] || ! grep -qE "$ES_JOB_DE_E2E" <<<"$nombre"; then propio=1; continue; fi
    texto=$(log_del_job "$job" "$run")
    hallados=$(grep -oE "$SPEC_CAIDO_FORMA" <<<"$texto" | sort -u)
    [ -n "$hallados" ] || { propio=1; continue; }
    [ -n "$propios" ] || propios=$(ghr api --paginate "repos/{owner}/{repo}/pulls/$pr/files?per_page=100" --jq '.[].filename' 2>/dev/null) || return 0
    while IFS= read -r s; do
      if grep -qxF -- "${s%:*}" <<<"$propios"; then propio=1; else specs="$specs $s"; fi
    done <<<"$hallados"
  done <<<"$caidos"
  [ -n "$specs" ] || return 0
  est_set "$id" specs_ajenos "$(tr ' ' '\n' <<<"$specs" | sed '/^$/d' | sort -u | paste -sd' ')"
  est_set "$id" specs_ajenos_sha "$(jq -r '.headRefOid // ""' <<<"$j")"
  [ -z "$propio" ] || est_set "$id" specs_ajenos_propio 1
  return 0
}

# id pr json-del-pr → el rojo del CI va a una sesión de arreglo, con lo que cayó de ajeno anotado.
a_ci_rojo() {
  guardar_specs_ajenos "$1" "$2" "$3"
  a_arreglar "$1" "$(motivo_ci "$2" "$3")"
}

# id-del-que-se-integró pr → pone al día sin sesión a las tareas que caían en un spec que ese PR modificó.
al_dia_por_spec_arreglado() {
  local arreglo=$1 pr=$2 tocados="" otra specs estado hechos s sha rc veces por_que
  for otra in $(ids); do
    [ "$otra" != "$arreglo" ] || continue
    specs=$(est_get "$otra" specs_ajenos)
    [ -n "$specs" ] || continue
    estado=$(estado_de "$otra")
    case "$estado" in esperando_ci | por_arreglar) ;; *) continue ;; esac
    # Una tarea que espera a una urgente (ajeno-de-main.sh) tiene su propio camino.
    [ -z "$(est_get "$otra" ajeno_spec)" ] || continue
    [ -z "$(est_get "$otra" specs_ajenos_propio)" ] || continue
    if [ -z "$tocados" ]; then
      tocados=$(ghr api --paginate "repos/{owner}/{repo}/pulls/$pr/files?per_page=100" --jq '.[].filename' 2>/dev/null) || return 0
      [ -n "$tocados" ] || return 0
    fi
    hechos=""
    for s in $specs; do
      grep -qxF -- "${s%:*}" <<<"$tocados" && hechos="$hechos, $s"
    done
    [ -n "$hechos" ] || continue
    # La lista vale para la punta en que cayó: una más nueva (la sesión de arreglo empujó) ya es otro CI.
    sha=$(est_get "$otra" specs_ajenos_sha)
    { [ -n "$sha" ] && [ "$(git -C "$WTS/$otra" rev-parse HEAD 2>/dev/null)" = "$sha" ]; } || { specs_ajenos_olvidar "$otra"; continue; }
    specs_ajenos_olvidar "$otra" # una sola puesta al día por tarea, aunque el PR siguiente toque lo mismo
    rc=0
    ajeno_al_dia "$otra" "$(est_get "$otra" pr)" "$sha" || rc=$?
    if [ "$rc" != 0 ]; then
      if [ "$rc" = 1 ]; then por_que="no pude ponerla al día sin sesión"; else por_que="la rama ya tenía todo main"; fi
      log "$otra: $arreglo arregló ${hechos#, }, que la hacía caer, pero $por_que: sigue el camino de siempre"
      continue
    fi
    if [ "$estado" = por_arreglar ]; then
      # El rojo que la mandó a arreglar no era suyo: ese arreglo no se gastó.
      veces=$(num "$otra" arreglos)
      [ "$veces" -le 0 ] || est_set "$otra" arreglos $((veces - 1))
      est_set "$otra" estado esperando_ci
      est_del "$otra" motivo_retomar
    fi
    est_set "$otra" espera_sha "$sha"
    est_set "$otra" espera_hasta $(($(date +%s) + AJENO_VENTANA_S))
    log "$otra: $arreglo arregló ${hechos#, }, que la hacía caer: al día sin sesión"
    comentar "$otra" "$arreglo arregló \`${hechos#, }\`, que hacía caer este PR y la rama no toca: puse la rama al día con main sin abrir sesión y vuelvo a esperar al CI." >/dev/null
  done
  return 0
}
