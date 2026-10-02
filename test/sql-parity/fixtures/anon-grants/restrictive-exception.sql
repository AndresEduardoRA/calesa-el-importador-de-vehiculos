-- La excepción es por nombre exacto + tabla + RESTRICTIVE. Aquí hay tres:
--  (a) la excepcionada: pasa;
--  (b) mismo nombre pero PERMISSIVE: falla;
--  (c) RESTRICTIVE TO PUBLIC con otro nombre: falla.
CREATE POLICY "vehicle_transport: vehículo fuera de la papelera" ON "public"."vehicle_transport"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING (true);
CREATE POLICY "vehicle_transport: vehículo fuera de la papelera" ON "public"."vehicle_transport"
  AS PERMISSIVE FOR SELECT TO PUBLIC
  USING (true);
CREATE POLICY "otra restrictiva" ON "public"."vehicle_transport"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING (true);
