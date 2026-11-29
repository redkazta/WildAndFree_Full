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
        WHEN lower(trim(r.name)) IN (
          'owner', 'admin', 'administrador', 'administrator',
          'ceo', 'ceo wildgvng', 'ceo wild gvng', 'fundador', 'founder'
        ) THEN 'admin'
        WHEN lower(trim(r.name)) LIKE 'staff%'
          OR lower(trim(r.name)) IN ('manager', 'gerente', 'moderator', 'moderador', 'coordinator', 'coordinador') THEN 'staff'
        WHEN lower(trim(r.name)) IN ('artist', 'artista', 'talento', 'talent') THEN 'artist'
        ELSE 'fan'
      END
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = p_user_id
      ORDER BY CASE
        WHEN lower(trim(r.name)) IN (
          'owner', 'admin', 'administrador', 'administrator',
          'ceo', 'ceo wildgvng', 'ceo wild gvng', 'fundador', 'founder'
        ) THEN 5
        WHEN lower(trim(r.name)) LIKE 'staff%'
          OR lower(trim(r.name)) IN ('manager', 'gerente', 'moderator', 'moderador', 'coordinator', 'coordinador') THEN 4
        WHEN lower(trim(r.name)) IN ('artist', 'artista', 'talento', 'talent') THEN 3
        ELSE 2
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
