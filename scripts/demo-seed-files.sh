#!/usr/bin/env bash
# =====================================================================
# demo-seed-files.sh — lista de los nueve archivos de supabase/seed-demo/
# =====================================================================
# Se carga con `source` desde verify-demo.sh y db-reset-demo.sh para que las
# dos usen la misma lista. No ejecutar directamente.
#
# Después de sourcearlo quedan:
#   SQL_PATH_FLAGS  — el array `--sql-paths ./seed-demo/NN.sql …`, listo para
#                     `supabase db reset "${SQL_PATH_FLAGS[@]}"`.
#   Sale con 2 si falta algún archivo.
# =====================================================================

DEMO_FILES=(
  01_base 02_catalogos 03_inventario 04_crm 05_logistica_ops
  06_comercial 07_actividad 08_web_publica 09_chat
)
SQL_PATH_FLAGS=()
for f in "${DEMO_FILES[@]}"; do
  if [[ ! -f "supabase/seed-demo/$f.sql" ]]; then
    echo "ERROR: falta supabase/seed-demo/$f.sql" >&2
    exit 2
  fi
  SQL_PATH_FLAGS+=(--sql-paths "./seed-demo/$f.sql")
done
