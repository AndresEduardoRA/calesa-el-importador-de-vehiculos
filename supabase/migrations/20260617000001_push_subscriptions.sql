-- Push subscriptions: almacena los endpoints de Web Push por usuario
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id          uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint    text        NOT NULL,
  p256dh      text        NOT NULL,
  auth        text        NOT NULL,
  created_at  timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT push_subscriptions_user_endpoint_key UNIQUE (user_id, endpoint)
);

ALTER TABLE public.push_subscriptions OWNER TO postgres;

COMMENT ON TABLE public.push_subscriptions IS 'Suscripciones Web Push por usuario para notificaciones PWA.';

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- Cada usuario sólo puede ver y gestionar sus propias suscripciones
CREATE POLICY "push_subscriptions: gestionar propias"
  ON public.push_subscriptions
  FOR ALL
  TO authenticated
  USING  (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- El service role puede leer todas para enviar pushes
CREATE POLICY "push_subscriptions: service role lee todas"
  ON public.push_subscriptions
  FOR SELECT
  TO service_role
  USING (true);

-- Índice para buscar por usuario rápidamente
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id
  ON public.push_subscriptions (user_id);
