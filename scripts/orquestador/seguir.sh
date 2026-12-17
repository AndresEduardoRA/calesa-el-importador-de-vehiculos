# shellcheck shell=bash
# Seguir una sesión en la misma conversación con `claude -p --resume`, en vez de abrir una que vuelva a leer todo. Lo carga
# orquestador.sh (usa su `claude_en_el_worktree`, `despues_de_la_sesion`, `est_*` y `log`). Dos casos: la que terminó sin su línea
# RESULTADO (seguir_la_sesion, en el mismo proceso) y la que cortó el límite del plan (seguir_tras_limite, al volver a lanzarse).
# MAX_SEGUIR cuenta las dos: SEGUIDAS son las que lleva la sesión en curso.

id_de_sesion() { # salida.jsonl → deja ID_SESION; 1 si la salida no lo trae
  ID_SESION=$(jq -rR 'fromjson? | .session_id? // empty' "$1" 2>/dev/null | tail -n 1)
  [[ "$ID_SESION" =~ ^[A-Za-z0-9_-]+$ ]] || { ID_SESION=""; return 1; }
}

# -------------------------------------------------------------------------------------------------------- terminó sin RESULTADO

# Una sesión que terminó sin su línea RESULTADO se sigue en la misma conversación (`claude -p --resume`) si su salida dice por qué:
# trabajo en segundo plano sin terminar al llegar el último `result` (un `task_started` sin su `task_notification` antes de él: la sesión
# cerró el turno esperando un aviso) o un error de la API sin respuesta. Deja MOTIVO_SEGUIR y ID_SESION. Sin session_id no hay nada que
# seguir. Puro sobre el archivo: las líneas rotas se saltan.
ES_SIN_RESPUESTA='No response from API'
motivo_de_seguir() { # salida.jsonl
  local salida=$1 pendientes
  MOTIVO_SEGUIR=""
  id_de_sesion "$salida" || return 1
  pendientes=$(jq -cR 'fromjson? | select(.type == "result" or (.type == "system" and (.subtype == "task_started" or .subtype == "task_notification"))) | {type, subtype, task_id}' "$salida" 2>/dev/null |
    jq -s 'reduce .[] as $e ({p: {}, s: null};
      if $e.type == "result" then .s = (.p | keys)
      elif $e.subtype == "task_started" then .p[($e.task_id // "" | tostring)] = true
      else del(.p[($e.task_id // "" | tostring)]) end) | (.s // []) | length' 2>/dev/null)
  if [ "${pendientes:-0}" -gt 0 ]; then
    MOTIVO_SEGUIR="terminó con $pendientes tarea(s) en segundo plano sin terminar"
  elif { [ "$(jq -r '.is_error // false' <<<"${RESULTADO_JSON:-}" 2>/dev/null)" = true ] && grep -qF "$ES_SIN_RESPUESTA" <<<"$RESULTADO_TEXTO"; } ||
    tail -n 5 "$salida.err" 2>/dev/null | grep -qF "$ES_SIN_RESPUESTA"; then
    MOTIVO_SEGUIR="la cortó un error de la API sin respuesta"
  else
    return 1
  fi
}

# ¿Se puede seguir esta sesión? Quedan seguidas (MAX_SEGUIR por sesión) y su salida dice por qué terminó sin RESULTADO.
hay_que_seguir() { # salida.jsonl
  [ "${SEGUIDAS:-0}" -lt "${MAX_SEGUIR:-2}" ] && motivo_de_seguir "$1"
}

SEGUIR_MENSAJE="Sigue donde quedaste: espera el aviso de lo que lanzaste (o vuelve a lanzarlo si ya no corre) y termina con tu línea RESULTADO."

# Sigue la sesión que acaba de terminar sin RESULTADO, en el mismo worktree y carril (antes de soltarlo), y después revisa su resultado
# como el de cualquier sesión. Devuelve 1 si no corresponde seguirla (la retoma de siempre) y 0 si ya se ocupó de la tarea.
seguir_la_sesion() {
  local n p id motivo
  [ -n "${SALIDA_ACTUAL:-}" ] && hay_que_seguir "$SALIDA_ACTUAL" || return 1
  id=$ID_SESION
  motivo=$MOTIVO_SEGUIR
  SEGUIDAS=$((${SEGUIDAS:-0} + 1))
  n=$(($(num "$ID" sesiones) + 1))
  est_set "$ID" sesiones "$n"
  p="$EST/$ID/prompt-$n-seguir.md"
  printf '%s\n' "$SEGUIR_MENSAJE" >"$p"
  log "$ID: sigo la sesión $id con --resume ($SEGUIDAS/${MAX_SEGUIR:-2}): $motivo"
  claude_en_el_worktree "sesion-$n-seguir" "$SESION_MODELO" "$SESION_EFFORT" "$SESION_MODO" "$p" --resume "$id" "${SESION_EXTRA[@]}" || return 0
  despues_de_la_sesion
}

# ------------------------------------------------------------------------------------------------------ cortada por el límite

# La marca (estado/<ID>/seguir_tras_limite), una línea: session_id, modelo, effort, modo, las seguidas que lleva esa sesión y la huella
# de la spec con la que corría.
huella_de_la_spec() { cuerpo "$SPEC" | cksum | tr ' ' '-'; }

marcar_para_seguir() { # salida.jsonl modelo effort modo — la sesión que acaba de cortar el límite
  [ "${SEGUIDAS:-0}" -lt "${MAX_SEGUIR:-2}" ] && id_de_sesion "$1" || return 0
  guardar_marca_de_seguir "$ID_SESION $2 $3 $4 ${SEGUIDAS:-0} $(huella_de_la_spec)"
  log "$ID: al volver sigo la sesión $ID_SESION con --resume"
}

guardar_marca_de_seguir() { [ -z "$1" ] || est_set "$ID" seguir_tras_limite "$1"; }
olvidar_seguir_tras_limite() { est_del "$1" seguir_tras_limite; } # id

hubo_respuesta() { jq -cR 'fromjson? | select(.type == "assistant")' "$1" 2>/dev/null | grep -q .; } # salida.jsonl

# Sigue la sesión marcada. 0: corrió (falta despues_de_la_sesion) · 1: no hay qué seguir o el --resume falló (va la sesión de
# siempre) · 2: se cortó otra vez y la tarea ya quedó en su estado. La marca se consume al lanzar: un corte que no es del límite
# (tiempo, reinicio) no la repite.
seguir_tras_limite() {
  local marca id modelo effort modo seguidas huella n p rc=0 extra=()
  marca=$(est_get "$ID" seguir_tras_limite)
  [ -n "$marca" ] || return 1
  olvidar_seguir_tras_limite "$ID"
  read -r id modelo effort modo seguidas huella <<<"$marca"
  if [ "$seguidas" -ge "${MAX_SEGUIR:-2}" ]; then return 1; fi
  if [ "$huella" != "$(huella_de_la_spec)" ]; then
    log "$ID: la spec cambió desde el corte: no sigo la sesión $id, va una nueva"
    return 1
  fi
  [ -n "${HERRAMIENTAS_EXTRA:-}" ] && extra=(--allowedTools "$HERRAMIENTAS_EXTRA")
  SEGUIDAS=$((seguidas + 1)) SESION_MODELO=$modelo SESION_EFFORT=$effort SESION_MODO=$modo SESION_EXTRA=("${extra[@]}")
  PERMITE_SESION=$(campo "$SPEC" permite)
  n=$(($(num "$ID" sesiones) + 1))
  est_set "$ID" sesiones "$n"
  p="$EST/$ID/prompt-$n-seguir.md"
  cp "$PROMPTS/seguir-tras-limite.md" "$p"
  log "$ID: sigo la sesión $id con --resume ($SEGUIDAS/${MAX_SEGUIR:-2}): la cortó el límite del plan"
  TRAS_LIMITE=$marca claude_en_el_worktree "sesion-$n-seguir" "$modelo" "$effort" "$modo" "$p" --resume "$id" "${extra[@]}" || rc=$?
  case "$rc" in
    0) return 0 ;;
    2)
      log "$ID: no se pudo seguir la sesión $id ($(tail -n 3 "$SALIDA_ACTUAL.err" | tr '\n' ' ')): va una sesión nueva"
      return 1
      ;;
    *) return 2 ;;
  esac
}
