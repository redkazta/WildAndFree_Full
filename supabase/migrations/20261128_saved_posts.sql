-- =====================================================
-- Publicaciones guardadas (pestaña "Guardados")
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.saved_posts (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS saved_posts_user_post_uidx
  ON public.saved_posts(user_id, post_id);
CREATE INDEX IF NOT EXISTS saved_posts_user_created_idx
  ON public.saved_posts(user_id, created_at DESC);

ALTER TABLE public.saved_posts ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.saved_posts TO authenticated;

DROP POLICY IF EXISTS "Users read own saved posts" ON public.saved_posts;
CREATE POLICY "Users read own saved posts" ON public.saved_posts
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users save own posts" ON public.saved_posts;
CREATE POLICY "Users save own posts" ON public.saved_posts
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own saved posts" ON public.saved_posts;
CREATE POLICY "Users delete own saved posts" ON public.saved_posts
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

SELECT count(*) AS guardados FROM public.saved_posts;
