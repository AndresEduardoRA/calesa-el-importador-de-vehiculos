# shellcheck shell=bash
# Lo que se arregla sin abrir una sesión de arreglo (README.md › «Cómo decide»): casos que en una tanda costaban una sesión de Opus y
# una hora de reloj cada uno, y que no piden criterio.
#   - `reintentar_ci_ajeno`: todo lo caído en el CI es ajeno al PR (un bloque de e2e en specs que el PR no toca, o la máquina del CI:
#     Docker, la red, el runner, GitHub) → se vuelven a correr los jobs caídos, hasta REINTENTOS_CI_POR_PUNTA veces por punta del PR
#     (un bloque de e2e sólo si el spec caído cae también en `main` u otro PR: una vez por punta).
#   - `poner_al_dia_sin_sesion`: el PR choca con main sólo en docs Markdown (las listas que suman todas las tareas: PENDIENTES,
#     DECISIONES, LECCIONES…), fichas `src/**/CLAUDE.md` o reglas `.claude/rules/*.md` → merge de main con la unión de las dos partes, sólo si
#     en cada bloque en choque los dos lados agregan (la base vacía); si uno reescribió o borró líneas, en un doc o una ficha se toman las líneas de
#     main y se suman las nuevas de la rama (`unir-con-main.mjs`) y `mapa.sh --check` decide.
#     `docs/RENDIMIENTO.md` y `e2e/soporte/presupuestos.ts` unen además sus topes (`unir-topes.mjs`): si en el bloque sólo difieren números,
#     la línea de main con el mayor tope; un tope que baja o cualquier otra diferencia, a la sesión. Si choca algo más, va la sesión. Es el
#     arreglo de un choque (o de un e2e roto en main), no una puesta al día de rutina: la cola de integración prueba el PR combinado.
#   - `migraciones_tras_main`: otra tarea integró una migración más nueva que las de la rama (el CI exige que las del PR vayan después,
#     scripts/guardas/orden-de-migraciones.test.ts; en la cola de integración, contra lo de delante) → merge de main y las de la rama
#     renombradas, en su orden, con la hora de ahora. Lo llaman el rojo del PR y la salida de la cola (integracion.sh).
# `caidos_ajenos` (si todo lo caído es ajeno al PR) y `finales_de_logs` (el final del log de cada job caído) los usan también el motivo
# del CI (orquestador.sh › `motivo_ci`) y la salida de la cola de integración (integracion.sh).
# Lo carga orquestador.sh con `source`; usa sus `EST`, `WTS`, `log`, `est_get`, `est_set`, `ghr` y `campo`/`spec_de`.

# Los nombres de los jobs de e2e del CI (`e2e · bloque i de n`; `e2e · compilar la app` no: si no compila, es del PR).
ES_JOB_DE_E2E='^e2e · bloque '
# Lo que en el log de un job caído dice que cayó la máquina del CI y no el PR. Estrecho a propósito: un falso positivo cuesta una vuelta
# del CI; uno que falta, una sesión.
ES_INFRA='failed to start containers|Error response from daemon|toomanyrequests|pull rate limit|The runner has received a shutdown signal|lost communication with the server|No space left on device|ERR_PNPM_(META_FETCH_FAIL|FETCH_[0-9]+|SOCKET_TIMEOUT)|EAI_AGAIN|Failed to download action|Unable to resolve action|is unhealthy'
MIGRACIONES=supabase/migrations

# json-del-pr → una línea «nombre<TAB>job<TAB>run» por job caído (sin el agregador «Listo»).
jobs_caidos() {
  local nombre url
  jq -r '.statusCheckRollup[]? | select(.__typename == "CheckRun" and .conclusion == "FAILURE" and ((.name | startswith("Listo")) | not)) | [.name, (.detailsUrl // "")] | @tsv' <<<"$1" |
    while IFS=$'\t' read -r nombre url; do
      printf '%s\t%s\t%s\n' "$nombre" "$(sed -nE 's#.*/job/([0-9]+).*#\1#p' <<<"$url")" "$(sed -nE 's#.*/actions/runs/([0-9]+).*#\1#p' <<<"$url")"
    done
}

# job run → lo que falló de ese job (sin job, lo de toda la corrida: ahí el final es el del agregador, que no dice nada).
log_del_job() {
  if [ -n "$1" ]; then ghr run view --job "$1" --log-failed 2>/dev/null; else ghr run view "$2" --log-failed 2>/dev/null; fi
}

# id json-del-pr → 0 si ya cayó un job que no es un bloque de e2e (lint, tipos, pruebas, base, el build) sin la firma de la máquina del
# CI: ese rojo es del PR y va a la sesión sin esperar a «Listo», que llega tras los bloques de e2e (unos 20 min después de un rojo que
# cae en el primero). Los bloques de e2e sí esperan a «Listo»: relanzar lo ajeno pide la corrida terminada. Un job ya juzgado de la
# máquina no se vuelve a leer en cada vuelta (`temprano_visto`).
cayo_lo_del_pr() {
  local id=$1 nombre job run vistos
  vistos=$(est_get "$id" temprano_visto)
  while IFS=$'\t' read -r nombre job run; do
    grep -qE "$ES_JOB_DE_E2E" <<<"$nombre" && continue
    [ -n "$run" ] || continue
    [[ " $vistos " == *" ${job:-$run} "* ]] && continue
    if grep -qE "$ES_INFRA" <<<"$(log_del_job "$job" "$run")"; then
      vistos="$vistos ${job:-$run}"
      est_set "$id" temprano_visto "$vistos"
      continue
    fi
    return 0
  done < <(jobs_caidos "$2")
  return 1
}

# Cuántos días atrás se mira si un spec cae también fuera de la rama, y cuántas corridas caídas se leen.
DIAS_AJENO=${DIAS_AJENO:-3}
CORRIDAS_AJENO=${CORRIDAS_AJENO:-8}

# pr run... → carga en OTROS_LOGS el log de lo caído en las últimas corridas del CI de otras ramas (main, otros PR), sin las del PR.
# 1 si GitHub no responde: el spec se trata como propio.
otros_logs_cargar() {
  local pr=$1 rama corridas r
  shift
  [ -z "${OTROS_LOGS_PR:-}" ] || [ "$OTROS_LOGS_PR" != "$pr" ] || return 0
  rama=$(ghr pr view "$pr" --json headRefName --jq .headRefName 2>/dev/null || true)
  corridas=$(ghr run list --workflow ci.yml --status failure --limit 30 --json databaseId,headBranch,createdAt 2>/dev/null) || return 1
  corridas=$(jq -r --arg rama "$rama" --argjson dias "$DIAS_AJENO" --argjson n "$CORRIDAS_AJENO" \
    '[.[] | select(.headBranch != $rama and ((.createdAt | fromdateiso8601) > (now - $dias * 86400)))] | .[:$n][] | .databaseId' <<<"$corridas") || return 1
  OTROS_LOGS=""
  for r in $corridas; do
    [[ " $* " == *" $r "* ]] && continue
    OTROS_LOGS="$OTROS_LOGS
$(log_del_job "" "$r")"
  done
  OTROS_LOGS_PR=$pr
}

# pr spec runs → 0 si ese spec cayó también en `main` o en otro PR en los últimos días (señal de que el rojo no es de la rama).
spec_cae_fuera() {
  local pr=$1 spec=$2
  shift 2
  otros_logs_cargar "$pr" "$@" || return 1
  grep -qF -- "$spec" <<<"$OTROS_LOGS"
}

# pr caídos(tsv de jobs_caidos) → 0 si todo lo caído es ajeno al PR: la máquina del CI, o un bloque de e2e cuyos specs caídos el PR no
# toca y que caen también en `main` u otro PR (que el PR no los toque ya no alcanza: lo que la rama cambia rompe specs que no toca).
# Deja en CAIDOS_QUE el qué («, <job> (por qué)» por job), en CAIDOS_RUNS las corridas y CAIDOS_E2E=1 si hay un bloque de e2e por señal
# de otras ramas (no de la máquina). 1 si algo es del PR (lint, tipos, pruebas, base o el build sin la firma de la máquina; un spec que
# el PR toca o que sólo cae en la rama) o no se pudo leer.
caidos_ajenos() {
  local pr=$1 nombre job run log propios="" spec
  CAIDOS_QUE="" CAIDOS_RUNS="" CAIDOS_E2E=""
  OTROS_LOGS_PR=""
  [ -n "$2" ] || return 1
  while IFS=$'\t' read -r nombre job run; do
    [ -n "$run" ] || return 1
    log=$(log_del_job "$job" "$run")
    if grep -qE "$ES_INFRA" <<<"$log"; then
      CAIDOS_QUE="$CAIDOS_QUE, $nombre (la máquina del CI)"
    elif grep -qE "$ES_JOB_DE_E2E" <<<"$nombre"; then
      # Un spec caído que el PR toca es del PR: nada de reintentar.
      [ -n "$propios" ] || propios=$(ghr api --paginate "repos/{owner}/{repo}/pulls/$pr/files?per_page=100" --jq '.[].filename' 2>/dev/null) || return 1
      grep -oE 'e2e/[A-Za-z0-9_./-]+\.spec\.ts' <<<"$log" | grep -qxF -f <(printf '%s\n' "$propios") && return 1
      # Y uno que sólo cae en esta rama también: sin señal de main u otro PR, va la sesión.
      local hay=""
      while read -r spec; do
        hay=1
        spec_cae_fuera "$pr" "$spec" "$run" || return 1
      done < <(grep -oE 'e2e/[A-Za-z0-9_./-]+\.spec\.ts' <<<"$log" | sort -u)
      [ -n "$hay" ] || return 1
      CAIDOS_QUE="$CAIDOS_QUE, $nombre (e2e que cae también fuera de la rama)"
      CAIDOS_E2E=1
    else
      # Lint, tipos, pruebas, base o el build caídos sin señal de la máquina: son del PR.
      return 1
    fi
    [[ " $CAIDOS_RUNS " == *" $run "* ]] || CAIDOS_RUNS="$CAIDOS_RUNS $run"
  done <<<"$2"
}

# caídos(tsv de jobs_caidos) → el final del log de hasta 3 jobs caídos, para el motivo de la sesión de arreglo.
finales_de_logs() {
  local nombre job run ver n=0
  while IFS=$'\t' read -r nombre job run; do
    [ -n "$run" ] || continue
    n=$((n + 1))
    [ "$n" -le 3 ] || break
    echo
    if [ -n "$job" ]; then ver="--job $job"; else ver=$run; fi
    echo "### Final del log de «$nombre» (completo: gh run view $ver --log-failed)"
    echo '```'
    log_del_job "$job" "$run" | tail -n 120 | cut -c1-400
    echo '```'
  done <<<"$1"
}

# id pr json-del-pr → 0 si relanzó lo caído o espera el relanzamiento recién pedido (no hay que abrir sesión), 1 si no corresponde.
reintentar_ci_ajeno() {
  local id=$1 pr=$2 j=$3 sha n caidos r
  sha=$(jq -r .headRefOid <<<"$j")
  [ -n "$sha" ] || return 1
  n=0
  if [ "$(est_get "$id" reintento_ci)" = "$sha" ]; then
    # Ya se relanzó esta punta: los primeros minutos GitHub todavía puede mostrar el rojo viejo; después, el rojo es de verdad.
    [ "$(date +%s)" -lt $(($(est_get "$id" reintento_ci_en) + 600)) ] && return 0
    n=$(est_get "$id" reintentos_ci)
    n=${n:-1}
    [ "$n" -lt "${REINTENTOS_CI_POR_PUNTA:-2}" ] || return 1
  fi
  caidos=$(jobs_caidos "$j")
  caidos_ajenos "$pr" "$caidos" || return 1
  # Un bloque de e2e en rojo ya cayó dos veces (Playwright reintenta una en CI) y cada vuelta son ~20 min: con la señal de que cae
  # también fuera de la rama, una sola vez por punta (una punta nueva es otra corrida).
  if [ -n "$CAIDOS_E2E" ]; then
    [ "$(est_get "$id" e2e_ajeno_relanzado)" != "$sha" ] || return 1
    est_set "$id" e2e_ajeno_relanzado "$sha"
  fi
  est_set "$id" reintento_ci "$sha"
  est_set "$id" reintento_ci_en "$(date +%s)"
  est_set "$id" reintentos_ci $((n + 1))
  for r in $CAIDOS_RUNS; do
    ghr run rerun "$r" --failed >/dev/null 2>&1 || { log "$id: no se pudo relanzar la corrida $r del PR #$pr"; return 1; }
  done
  log "$id: el CI del PR #$pr cayó sólo en lo ajeno al PR (${CAIDOS_QUE#, }): relanzo lo caído ($((n + 1)) de ${REINTENTOS_CI_POR_PUNTA:-2} en esta punta) antes de abrir una sesión"
  return 0
}

# ------------------------------------------------------------------------------------------- ponerse al día con main sin sesión

# El worktree de la tarea, en su rama y limpio, o 1.
worktree_listo() { # id → imprime la rama
  local wt="$WTS/$1" rama
  [ -d "$wt" ] || return 1
  rama=$(campo "$(spec_de "$1")" rama)
  [ -n "$rama" ] && [ "$(git -C "$wt" symbolic-ref --quiet --short HEAD 2>/dev/null)" = "$rama" ] || return 1
  [ -z "$(git -C "$wt" status --porcelain)" ] || return 1
  echo "$rama"
}

# wt → las migraciones del índice que origin/main no tiene (las de la rama), en orden.
migraciones_propias() {
  comm -13 <(git -C "$1" ls-tree --name-only origin/main "$MIGRACIONES/" | sed 's#.*/##' | sort) \
    <(git -C "$1" ls-files "$MIGRACIONES" | sed 's#.*/##' | sort) | grep -E '^[0-9]{14}_[a-z0-9_]+\.sql$'
}

ultima_de_main() { git -C "$1" ls-tree --name-only origin/main "$MIGRACIONES/" | sed 's#.*/##' | grep -E '^[0-9]{14}_' | sort | tail -n 1; }

# wt → 0 si alguna migración de la rama no va después de la última de origin/main.
migraciones_fuera_de_orden() {
  local propias ultima
  propias=$(migraciones_propias "$1")
  ultima=$(ultima_de_main "$1")
  [ -n "$propias" ] && [ -n "$ultima" ] && [[ ! "$(head -n 1 <<<"$propias" | cut -c1-14)" > "${ultima:0:14}" ]]
}

# wt → renombra (git mv) todas las migraciones de la rama, en su orden, con la hora UTC de ahora (o un segundo después de la última de
# main, si el reloj va atrás); imprime cuántas. Todas y no sólo las viejas: así no cambia el orden entre ellas.
renumerar_migraciones() {
  local wt=$1 ultima t tope f n=0
  migraciones_fuera_de_orden "$wt" || return 0
  ultima=$(ultima_de_main "$wt")
  t=$(date -u +%s)
  tope=$(date -u -d "${ultima:0:8} ${ultima:8:2}:${ultima:10:2}:${ultima:12:2}" +%s)
  [ "$t" -gt "$tope" ] || t=$((tope + 1))
  for f in $(migraciones_propias "$wt"); do
    git -C "$wt" mv "$MIGRACIONES/$f" "$MIGRACIONES/$(date -u -d "@$t" +%Y%m%d%H%M%S)_${f#*_}" || return 1
    t=$((t + 1))
    n=$((n + 1))
  done
  echo "$n"
}

# base nuestro suyo → 0 si en cada bloque en choque la parte de la base está vacía (los dos lados sólo agregan líneas); 1 si un lado
# cambió o borró algo de la base, o si `git merge-file` falla.
solo_agregan() {
  local rc=0 salida
  salida=$(git merge-file -p --diff3 "$2" "$1" "$3") || rc=$?
  [ "$rc" -lt 128 ] || return 1
  awk '/^\|\|\|\|\|\|\|( |$)/ { b = 1; next } b && /^=======$/ { b = 0; next } b { malo = 1 } END { exit malo }' <<<"$salida"
}

# Lo que un choque con main puede unir sin sesión: los docs, las fichas de módulo, las reglas y los topes de los presupuestos.
ES_UNIBLE='^(docs/[^/]+\.md|src/(.+/)?CLAUDE\.md|\.claude/rules/[^/]+\.md|e2e/soporte/presupuestos\.ts)$'
# De esos, los que además unen sus topes (unir-topes.mjs): si en el bloque en choque sólo difieren números, la línea de main con el mayor tope.
ES_DE_TOPES='^(docs/RENDIMIENTO\.md|e2e/soporte/presupuestos\.ts)$'
UNIR_TOPES="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/unir-topes.mjs"
UNIR_CON_MAIN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/unir-con-main.mjs"
# Los .md donde, si un lado reescribió líneas, se toma lo de main y se suma lo nuevo de la rama (unir-con-main.mjs); `mapa.sh --check` decide.
ES_REESCRIBIBLE='^(docs/[^/]+\.md|src/(.+/)?CLAUDE\.md)$'
MAPA_SH=${MAPA_SH:-scripts/mapa.sh}
# 1 si el último `unir_un_choque` tomó lo de main (pide `mapa.sh --check` antes de empujar).
UNIDO_CON_MAIN=""

# archivo base nuestro suyo destino → 0 si lo une y deja el resultado en destino: la unión si los dos lados sólo agregan (menos el .ts de
# topes), o la de topes. 1 si no, con el porqué en MOTIVO_DE_NO_UNIR.
unir_un_choque() {
  MOTIVO_DE_NO_UNIR="un lado reescribió líneas"
  local agregan=""
  [ "$1" != e2e/soporte/presupuestos.ts ] && solo_agregan "$2" "$3" "$4" && agregan=1
  if grep -qE "$ES_REESCRIBIBLE" <<<"$1" && ! grep -qE "$ES_DE_TOPES" <<<"$1" &&
    node "$UNIR_CON_MAIN" "$2" "$3" "$4" >"$5" 2>/dev/null; then
    [ -n "$agregan" ] || UNIDO_CON_MAIN=1
    return 0
  fi
  if [ -n "$agregan" ]; then
    cp "$3" "$5"
    git merge-file --union "$5" "$2" "$4"
    return 0
  fi
  grep -qE "$ES_DE_TOPES" <<<"$1" || return 1
  MOTIVO_DE_NO_UNIR=$(node "$UNIR_TOPES" "$1" "$2" "$3" "$4" 2>&1 >"$5") && return 0
  MOTIVO_DE_NO_UNIR="un lado reescribió líneas y los topes no se unen: ${MOTIVO_DE_NO_UNIR:-sin motivo}"
  return 1
}

# id pr → merge de main en la rama (un choque sólo en docs, fichas, reglas o topes, donde los dos lados sólo agregan o sólo difieren en
# números, se une; otro choque deja todo como estaba), las migraciones de la rama
# después de las de main, y push (el arreglo de un choque, de una salida de la cola o de un e2e roto en main). 0 si empujó (o ya no había nada que hacer); 1 si va la sesión.
poner_al_dia_sin_sesion() {
  local id=$1 pr=$2 wt="$WTS/$1" rama chocan="" f base nuestro suyo unido renombradas hecho="" con_main=""
  rama=$(worktree_listo "$id") || return 1
  git -C "$wt" fetch -q origin main 2>/dev/null || return 1
  git -C "$wt" pull -q --ff-only origin "$rama" 2>/dev/null || true
  if ! git -C "$wt" merge -q --no-edit origin/main >/dev/null 2>&1; then
    chocan=$(git -C "$wt" diff --name-only --diff-filter=U)
    if [ -z "$chocan" ] || grep -qvE "$ES_UNIBLE" <<<"$chocan"; then
      git -C "$wt" merge --abort >/dev/null 2>&1
      return 1
    fi
    # Se une sólo si todos los archivos se unen (`unir_un_choque`). Si uno no, se aborta todo (ninguno se une) y va la sesión.
    UNIDO_CON_MAIN=""
    base=$(mktemp) nuestro=$(mktemp) suyo=$(mktemp) unido=$(mktemp -d)
    for f in $chocan; do
      git -C "$wt" show ":1:$f" >"$base" 2>/dev/null || : >"$base"
      git -C "$wt" show ":2:$f" >"$nuestro" 2>/dev/null || : >"$nuestro"
      git -C "$wt" show ":3:$f" >"$suyo" 2>/dev/null || : >"$suyo"
      if ! unir_un_choque "$f" "$base" "$nuestro" "$suyo" "$unido/$(printf %s "$f" | tr / _)"; then
        log "$id: el PR #$pr no se unió sin sesión ($f: $MOTIVO_DE_NO_UNIR)"
        rm -rf "$base" "$nuestro" "$suyo" "$unido"
        git -C "$wt" merge --abort >/dev/null 2>&1
        return 1
      fi
    done
    for f in $chocan; do
      cp "$unido/$(printf %s "$f" | tr / _)" "$wt/$f"
      git -C "$wt" add -- "$f"
    done
    rm -rf "$base" "$nuestro" "$suyo" "$unido"
    con_main=$UNIDO_CON_MAIN
    # Tomar lo de main y sumar lo nuevo de la rama lo decide `mapa.sh --check`: si cae, va la sesión.
    if [ -n "$con_main" ] && ! (cd "$wt" && bash "$MAPA_SH" --check >/dev/null 2>&1); then
      log "$id: el PR #$pr no se unió sin sesión (${chocan//$'\n'/, }: tomar lo de main y sumar lo de la rama no pasa mapa.sh --check)"
      git -C "$wt" merge --abort >/dev/null 2>&1
      return 1
    fi
    git -C "$wt" commit -q --no-edit >/dev/null 2>&1 || { git -C "$wt" merge --abort >/dev/null 2>&1; return 1; }
    hecho="los archivos que chocaban (${chocan//$'\n'/, }) unidos${con_main:+ (lo de main y lo nuevo de la rama)}"
  fi
  renombradas=$(renumerar_migraciones "$wt") || { git -C "$wt" reset -q --hard "origin/$rama" 2>/dev/null; return 1; }
  if [ -n "$renombradas" ]; then
    git -C "$wt" commit -q -m "chore(db): llevar las migraciones de la rama después de las de main" >/dev/null 2>&1 ||
      { git -C "$wt" reset -q --hard "origin/$rama" 2>/dev/null; return 1; }
    hecho="${hecho:+$hecho; }$renombradas migraciones renombradas después de las de main"
  fi
  if ! git -C "$wt" push -q origin "HEAD:$rama" >/dev/null 2>&1; then
    log "$id: puse al día el PR #$pr con main pero no pude empujar: va la sesión"
    return 1
  fi
  log "$id: el PR #$pr se puso al día con main sin abrir una sesión (${hecho:-merge sin choques})"
  return 0
}

# id pr → 0 si las migraciones de la rama quedaban antes de una de main y se pusieron después (empujado: el CI vuelve a correr); 1 si
# no hacía falta o no se pudo (sigue lo de siempre: el reintento, volver a encolar o la sesión).
migraciones_tras_main() {
  local id=$1 wt="$WTS/$1"
  worktree_listo "$id" >/dev/null || return 1
  git -C "$wt" fetch -q origin main 2>/dev/null || return 1
  migraciones_fuera_de_orden "$wt" || return 1
  poner_al_dia_sin_sesion "$id" "$2"
}
