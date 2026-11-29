-- =====================================================
-- Wild Gvng — Vistas y likes de historias
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
-- =====================================================

-- 1) Quién vio cada historia
CREATE TABLE IF NOT EXISTS public.story_views (
  story_id UUID NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (story_id, viewer_id)
);

CREATE INDEX IF NOT EXISTS story_views_viewer_idx ON public.story_views(viewer_id);
CREATE INDEX IF NOT EXISTS story_views_story_idx ON public.story_views(story_id, viewed_at DESC);

-- 2) Likes de historias
CREATE TABLE IF NOT EXISTS public.story_likes (
  story_id UUID NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (story_id, user_id)
);

CREATE INDEX IF NOT EXISTS story_likes_story_idx ON public.story_likes(story_id);

-- 3) RLS
ALTER TABLE public.story_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_likes ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.story_views TO authenticated;
GRANT SELECT ON public.story_likes TO anon, authenticated;
GRANT INSERT, DELETE ON public.story_likes TO authenticated;

DROP POLICY IF EXISTS "Story views: own or owner" ON public.story_views;
CREATE POLICY "Story views: own or owner" ON public.story_views
FOR SELECT TO authenticated
USING (
  viewer_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.stories s
    WHERE s.id = story_id AND s.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Story views: insert own" ON public.story_views;
CREATE POLICY "Story views: insert own" ON public.story_views
FOR INSERT TO authenticated
WITH CHECK (viewer_id = auth.uid());

DROP POLICY IF EXISTS "Story likes are public" ON public.story_likes;
CREATE POLICY "Story likes are public" ON public.story_likes
FOR SELECT TO public
USING (true);

DROP POLICY IF EXISTS "Story likes: insert own" ON public.story_likes;
CREATE POLICY "Story likes: insert own" ON public.story_likes
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Story likes: delete own" ON public.story_likes;
CREATE POLICY "Story likes: delete own" ON public.story_likes
FOR DELETE TO authenticated
USING (user_id = auth.uid());

-- 4) Lista de vistas para el dueño de la historia
CREATE OR REPLACE FUNCTION public.get_story_viewers(p_story_id UUID)
RETURNS TABLE(
  id UUID,
  nombre TEXT,
  username TEXT,
  avatar_url TEXT,
  viewed_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.nombre, p.username, p.avatar_url, sv.viewed_at
  FROM public.story_views sv
  JOIN public.profiles p ON p.id = sv.viewer_id
  WHERE sv.story_id = p_story_id
    AND EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = p_story_id AND s.user_id = auth.uid()
    )
  ORDER BY sv.viewed_at DESC
  LIMIT 500;
$$;

REVOKE ALL ON FUNCTION public.get_story_viewers(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_story_viewers(UUID) TO authenticated;

-- 5) Realtime para likes en vivo (notificaciones)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'story_likes'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.story_likes;
  END IF;
END $$;

-- 6) Aprovechar para que staff/admin reconozca los nombres nuevos de rol
CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.resolve_user_role(auth.uid()) IN ('admin', 'staff');
$$;

GRANT EXECUTE ON FUNCTION public.is_staff_or_admin() TO authenticated;

-- Verificación
SELECT
  (SELECT count(*) FROM public.story_views) AS vistas,
  (SELECT count(*) FROM public.story_likes) AS likes;
