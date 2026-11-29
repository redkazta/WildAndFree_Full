-- =====================================================
-- Vistas de historias destacadas (por destacada, no por historia)
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
--
-- Antes el anillo "visto" se calculaba revisando si todas las historias
-- de la destacada estaban vistas. Como una historia puede pertenecer a
-- varias destacadas, abrir una marcaba otras como vistas. Esta tabla
-- registra la vista de la destacada como tal.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.highlight_views (
  highlight_id UUID NOT NULL REFERENCES public.highlights(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (highlight_id, viewer_id)
);

CREATE INDEX IF NOT EXISTS highlight_views_viewer_idx
  ON public.highlight_views(viewer_id);

ALTER TABLE public.highlight_views ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.highlight_views TO authenticated;

DROP POLICY IF EXISTS "Users read own highlight views" ON public.highlight_views;
CREATE POLICY "Users read own highlight views" ON public.highlight_views
  FOR SELECT TO authenticated
  USING (viewer_id = auth.uid());

DROP POLICY IF EXISTS "Users insert own highlight views" ON public.highlight_views;
CREATE POLICY "Users insert own highlight views" ON public.highlight_views
  FOR INSERT TO authenticated
  WITH CHECK (viewer_id = auth.uid());

DROP POLICY IF EXISTS "Users update own highlight views" ON public.highlight_views;
CREATE POLICY "Users update own highlight views" ON public.highlight_views
  FOR UPDATE TO authenticated
  USING (viewer_id = auth.uid())
  WITH CHECK (viewer_id = auth.uid());

-- Verificación
SELECT count(*) AS vistas_registradas FROM public.highlight_views;
