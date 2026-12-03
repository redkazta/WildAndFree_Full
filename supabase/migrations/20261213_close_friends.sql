-- =====================================================
-- Wild Gvng — Close friends para historias
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
-- Idempotente.
--
-- Reglas:
--   · Una historia puede ser pública o solo para close friends.
--   · El dueño gestiona su lista de close friends.
--   · El admin ve todas las historias close friends de todos.
--   · Los admins no aparecen en la lista de vistas de una historia.
-- =====================================================

-- 1) Lista de close friends por dueño
CREATE TABLE IF NOT EXISTS public.close_friends (
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  friend_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (owner_id, friend_id),
  CHECK (owner_id <> friend_id)
);

CREATE INDEX IF NOT EXISTS close_friends_friend_idx
  ON public.close_friends(friend_id);

-- 2) Historias con audiencia
ALTER TABLE public.stories
  ADD COLUMN IF NOT EXISTS close_friends_only BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS stories_close_friends_idx
  ON public.stories(user_id, close_friends_only, expires_at);

-- 3) Helpers de rol
CREATE OR REPLACE FUNCTION public.is_admin_user(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user_id IS NOT NULL
    AND (
      public.resolve_user_role(p_user_id) = 'admin'
      OR EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.roles r ON r.id = ur.role_id
        WHERE ur.user_id = p_user_id
          AND (lower(r.name) LIKE 'ceo%' OR lower(r.name) LIKE '%owner%')
      )
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin_user(UUID) TO anon, authenticated;

-- 4) RLS de close_friends
ALTER TABLE public.close_friends ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.close_friends TO authenticated;

DROP POLICY IF EXISTS "Close friends visible to owner, friend or admin" ON public.close_friends;
CREATE POLICY "Close friends visible to owner, friend or admin" ON public.close_friends
  FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR friend_id = auth.uid()
    OR public.is_admin_user(auth.uid())
  );

DROP POLICY IF EXISTS "Close friends managed by owner" ON public.close_friends;
CREATE POLICY "Close friends managed by owner" ON public.close_friends
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "Close friends removed by owner" ON public.close_friends;
CREATE POLICY "Close friends removed by owner" ON public.close_friends
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- 5) Los admins entran automáticamente a la lista de close friends
INSERT INTO public.close_friends (owner_id, friend_id)
SELECT p.id, admin_ids.id
FROM public.profiles p
CROSS JOIN (
  SELECT DISTINCT ur.user_id AS id
  FROM public.user_roles ur
  JOIN public.roles r ON r.id = ur.role_id
  WHERE lower(r.name) IN ('admin', 'owner')
     OR lower(r.name) LIKE 'ceo%'
) admin_ids
WHERE p.id <> admin_ids.id
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.ensure_admins_in_close_friends()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.close_friends_only THEN
    INSERT INTO public.close_friends (owner_id, friend_id)
    SELECT NEW.user_id, admin_ids.id
    FROM (
      SELECT DISTINCT ur.user_id AS id
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE lower(r.name) IN ('admin', 'owner')
         OR lower(r.name) LIKE 'ceo%'
    ) admin_ids
    WHERE admin_ids.id <> NEW.user_id
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS stories_ensure_admins ON public.stories;
CREATE TRIGGER stories_ensure_admins
  AFTER INSERT ON public.stories
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_admins_in_close_friends();

-- Altas nuevas: el admin también entra a su lista de close friends
CREATE OR REPLACE FUNCTION public.add_admins_to_new_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.close_friends (owner_id, friend_id)
  SELECT NEW.id, admin_ids.id
  FROM (
    SELECT DISTINCT ur.user_id AS id
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE lower(r.name) IN ('admin', 'owner')
       OR lower(r.name) LIKE 'ceo%'
  ) admin_ids
  WHERE admin_ids.id <> NEW.id
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_add_admins_close_friends ON public.profiles;
CREATE TRIGGER profiles_add_admins_close_friends
  AFTER INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.add_admins_to_new_profile();

-- 6) Lectura de historias según audiencia
DROP POLICY IF EXISTS "Stories are public" ON public.stories;
DROP POLICY IF EXISTS "Stories visible to audience" ON public.stories;
CREATE POLICY "Stories visible to audience" ON public.stories
  FOR SELECT TO public
  USING (
    close_friends_only = FALSE
    OR user_id = auth.uid()
    OR public.is_admin_user(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.close_friends cf
      WHERE cf.owner_id = stories.user_id
        AND cf.friend_id = auth.uid()
    )
  );

-- 7) Vistas: los admins no se registran ni se muestran
DROP POLICY IF EXISTS "Story views: insert own" ON public.story_views;
CREATE POLICY "Story views: insert own" ON public.story_views
  FOR INSERT TO authenticated
  WITH CHECK (
    viewer_id = auth.uid()
    AND NOT public.is_admin_user(auth.uid())
  );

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
    AND NOT public.is_admin_user(sv.viewer_id)
    AND EXISTS (
      SELECT 1 FROM public.stories s
      WHERE s.id = p_story_id AND s.user_id = auth.uid()
    )
  ORDER BY sv.viewed_at DESC
  LIMIT 500;
$$;

REVOKE ALL ON FUNCTION public.get_story_viewers(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_story_viewers(UUID) TO authenticated;

-- Limpieza de vistas antiguas de admins
DELETE FROM public.story_views sv
WHERE public.is_admin_user(sv.viewer_id);

-- 8) Verificación
SELECT
  (SELECT count(*) FROM public.close_friends) AS close_friends_total,
  (SELECT count(DISTINCT owner_id) FROM public.close_friends) AS duenos_con_lista,
  (SELECT count(*) FROM public.stories WHERE close_friends_only) AS historias_close,
  (SELECT count(*) FROM public.story_views) AS vistas_visibles;
