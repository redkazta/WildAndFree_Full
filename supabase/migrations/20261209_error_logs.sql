-- =====================================================
-- Wild Gvng — Logs internos (404 y errores de cliente)
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
--
-- Cualquiera puede insertar (404/errores), pero solo
-- staff/admin puede leer o limpiar desde /erp/logs.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.error_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  path TEXT,
  status INTEGER DEFAULT 500,
  message TEXT,
  stack TEXT,
  user_agent TEXT,
  referrer TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.error_logs
  ADD COLUMN IF NOT EXISTS stack TEXT;

CREATE INDEX IF NOT EXISTS error_logs_created_at_idx
  ON public.error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS error_logs_status_idx
  ON public.error_logs(status);

ALTER TABLE public.error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can insert error logs" ON public.error_logs;
CREATE POLICY "Anyone can insert error logs" ON public.error_logs
  FOR INSERT TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Staff read error logs" ON public.error_logs;
CREATE POLICY "Staff read error logs" ON public.error_logs
  FOR SELECT TO authenticated
  USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "Staff delete error logs" ON public.error_logs;
CREATE POLICY "Staff delete error logs" ON public.error_logs
  FOR DELETE TO authenticated
  USING (public.is_staff_or_admin());

GRANT INSERT ON public.error_logs TO anon, authenticated;
GRANT SELECT, DELETE ON public.error_logs TO authenticated;

-- Verificación
SELECT count(*) AS logs_registrados FROM public.error_logs;
