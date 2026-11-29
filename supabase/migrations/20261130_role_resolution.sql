-- =====================================================
-- Wild Gvng — Resolución canónica de roles + lectura pública
-- Ejecutar en el SQL Editor de Supabase (después de las demás).
-- Idempotente.
--
-- Arregla:
--  · `admin` aparecía como Fan porque user_roles devolvía [] (RLS).
--  · Los roles tienen nombres inconsistentes (CEO WildGvng, Manager,
--    Artista, Fan, admin…) y el cliente comparaba strings crudos.
--  · profiles.role estaba desactualizado (admin → fan).
-- =====================================================

-- 1) Clave canónica para cualquier nombre de rol
CREATE OR REPLACE FUNCTION public.role_key(p_name TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_name IS NULL THEN NULL
    WHEN lower(trim(p_name)) IN (
      'owner', 'admin', 'administrador', 'administrator',
      'ceo', 'ceo wildgvng', 'ceo wild gvng', 'fundador', 'founder'
    ) THEN 'admin'
    WHEN lower(trim(p_name)) LIKE 'staff%'
      OR lower(trim(p_name)) IN (
        'manager', 'gerente', 'moderator', 'moderador', 'coordinator', 'coordinador'
      ) THEN 'staff'
    WHEN lower(trim(p_name)) IN ('artist', 'artista', 'talento', 'talent') THEN 'artist'
    WHEN lower(trim(p_name)) IN ('fan', 'fans', 'user', 'usuario', 'guest', 'invitado') THEN 'fan'
    ELSE NULL
  END
$$;

-- 2) Columna role_key en roles (útil para auditoría y futuras queries)
ALTER TABLE public.roles ADD COLUMN IF NOT EXISTS role_key TEXT;
UPDATE public.roles SET role_key = public.role_key(name);

-- 3) Rol resuelto por usuario (user_roles manda sobre profiles.role)
CREATE OR REPLACE FUNCTION public.resolve_user_role(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT public.role_key(r.name)
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = p_user_id
        AND public.role_key(r.name) IS NOT NULL
      ORDER BY CASE public.role_key(r.name)
        WHEN 'admin' THEN 5
        WHEN 'staff' THEN 4
        WHEN 'artist' THEN 3
        WHEN 'fan' THEN 2
        ELSE 1
      END DESC
      LIMIT 1
    ),
    (
      SELECT public.role_key(p.role)
      FROM public.profiles p
      WHERE p.id = p_user_id
    ),
    'fan'
  );
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.resolve_user_role(auth.uid());
$$;

GRANT EXECUTE ON FUNCTION public.role_key(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_user_role(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO anon, authenticated;

-- 4) Reparar profiles.role para que coincida con el rol real
UPDATE public.profiles p
SET role = public.resolve_user_role(p.id)
WHERE p.role IS DISTINCT FROM public.resolve_user_role(p.id);

-- 5) Lectura pública de roles y tags (perfiles públicos)
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can view user roles" ON public.user_roles;
CREATE POLICY "Public can view user roles" ON public.user_roles
FOR SELECT TO public
USING (true);

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Roles are viewable by everyone" ON public.roles;
CREATE POLICY "Roles are viewable by everyone" ON public.roles
FOR SELECT TO public
USING (true);

ALTER TABLE public.user_has_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can view user tags" ON public.user_has_tags;
CREATE POLICY "Public can view user tags" ON public.user_has_tags
FOR SELECT TO public
USING (true);

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tags are viewable by everyone" ON public.tags;
CREATE POLICY "Tags are viewable by everyone" ON public.tags
FOR SELECT TO public
USING (true);

GRANT SELECT ON public.user_roles TO anon, authenticated;
GRANT SELECT ON public.roles TO anon, authenticated;
GRANT SELECT ON public.user_has_tags TO anon, authenticated;
GRANT SELECT ON public.tags TO anon, authenticated;

-- 6) Seguridad de follows/mensajes para admins (incluye CEO/Manager)
CREATE OR REPLACE FUNCTION public.can_receive_follows(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.resolve_user_role(p_user_id) <> 'admin';
$$;

GRANT EXECUTE ON FUNCTION public.can_receive_follows(UUID) TO anon, authenticated;

-- Los follows existentes hacia admins (CEO incluido) se eliminan y se bloquean
DO $$
BEGIN
  IF to_regclass('public.follows') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Users manage own follows" ON public.follows';
    EXECUTE 'CREATE POLICY "Users manage own follows" ON public.follows FOR ALL TO authenticated USING (auth.uid() = follower_id) WITH CHECK (auth.uid() = follower_id AND public.can_receive_follows(following_id))';
    EXECUTE 'DELETE FROM public.follows WHERE NOT public.can_receive_follows(following_id)';
  END IF;
END $$;

-- 7) Verificación rápida
SELECT
  p.username,
  p.role AS rol_legacy,
  COALESCE(
    (
      SELECT string_agg(DISTINCT COALESCE(r.name, r.internal_name), ', ')
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = p.id
    ),
    '—'
  ) AS roles_asignados,
  public.resolve_user_role(p.id) AS rol_resuelto
FROM public.profiles p
ORDER BY rol_resuelto, p.username;
