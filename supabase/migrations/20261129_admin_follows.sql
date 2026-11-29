-- =====================================================
-- Reglas de perfil admin: no recibe follows
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
-- =====================================================

CREATE OR REPLACE FUNCTION public.resolve_user_role(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT CASE
        WHEN lower(r.name) IN ('owner', 'admin') THEN 'admin'
        WHEN lower(r.name) LIKE 'staff%' THEN 'staff'
        WHEN lower(r.name) = 'artist' THEN 'artist'
        WHEN lower(r.name) = 'fan' THEN 'fan'
        ELSE lower(r.name)
      END
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = p_user_id
      ORDER BY CASE
        WHEN lower(r.name) IN ('owner', 'admin') THEN 5
        WHEN lower(r.name) LIKE 'staff%' THEN 4
        WHEN lower(r.name) = 'artist' THEN 3
        WHEN lower(r.name) = 'fan' THEN 2
        ELSE 1
      END DESC
      LIMIT 1
    ),
    (SELECT lower(p.role) FROM public.profiles p WHERE p.id = p_user_id),
    'fan'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_receive_follows(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.resolve_user_role(p_user_id) <> 'admin';
$$;

GRANT EXECUTE ON FUNCTION public.resolve_user_role(UUID) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.can_receive_follows(UUID) TO authenticated, anon;

DO $$
BEGIN
  IF to_regclass('public.follows') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Users manage own follows" ON public.follows';
    EXECUTE 'CREATE POLICY "Users manage own follows" ON public.follows FOR ALL TO authenticated USING (auth.uid() = follower_id) WITH CHECK (auth.uid() = follower_id AND public.can_receive_follows(following_id))';
    EXECUTE 'DELETE FROM public.follows WHERE NOT public.can_receive_follows(following_id)';
  END IF;
END $$;
