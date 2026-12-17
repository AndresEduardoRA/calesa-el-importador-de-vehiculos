# Se hace `source` desde los scripts de humo (rbac-smoke.sh, leak-guardrails-smoke.sh).
#
# resolve_db_container: imprime el contenedor de Postgres de ESTE árbol, `supabase_db_<project_id>`: el de SUPABASE_PROJECT_ID
# (en un carril lo exporta scripts/lib/carril.sh desde `.env.carril`) o, en la principal, el project_id de supabase/config.toml. Si ese contenedor no está corriendo, aborta con un mensaje claro: nunca cae en
# otro `supabase_db_*` (en esta máquina corren varios proyectos y tomar «el primero» medía la base equivocada).
# SUPABASE_CONFIG cambia el config a leer (sólo para probar el caso de error sin tocar el real).
resolve_db_container() {
  local config="${SUPABASE_CONFIG:-$REPO_ROOT/supabase/config.toml}"
  local project_id
  project_id="$(sed -n 's/^project_id[[:space:]]*=[[:space:]]*"\(.*\)"[[:space:]]*$/\1/p' "$config" | head -1)"
  if [[ -z "$project_id" ]]; then
    echo "ERROR: no encontré project_id en $config." >&2
    exit 2
  fi
  # En un carril, el project_id del carril (`.env.carril`, que exporta scripts/lib/carril.sh): nunca el de la principal.
  project_id="${SUPABASE_PROJECT_ID:-$project_id}"
  local name="supabase_db_${project_id}"
  if ! docker ps --format '{{.Names}}' | grep -qx "$name"; then
    echo "ERROR: no hay psql en el PATH y el contenedor $name (project_id = \"$project_id\") no está corriendo." >&2
    echo "       No uso otro supabase_db_*. Arrancá la base con: supabase start" >&2
    exit 2
  fi
  echo "$name"
}
