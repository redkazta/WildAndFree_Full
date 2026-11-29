-- =====================================================
-- Wild Gvng — Búsqueda pública de usuarios
-- Ejecutar en el SQL Editor de Supabase.
--
-- Regla: los admins/owners NUNCA aparecen en la búsqueda.
-- Usa resolve_user_role() para no depender de profiles.role.
-- =====================================================

CREATE OR REPLACE FUNCTION public.search_public_profiles(
  p_query TEXT DEFAULT '',
  p_limit INT DEFAULT 30
)
RETURNS TABLE(
  id UUID,
  nombre TEXT,
  username TEXT,
  avatar_url TEXT,
  role TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH q AS (
    SELECT
      lower(trim(coalesce(p_query, ''))) AS term,
      greatest(1, least(coalesce(p_limit, 30), 50)) AS lim
  )
  SELECT
    p.id,
    p.nombre,
    p.username,
    p.avatar_url,
    COALESCE(public.resolve_user_role(p.id), 'fan') AS role
  FROM public.profiles p
  CROSS JOIN q
  WHERE p.username IS NOT NULL
    AND trim(p.username) <> ''
    AND COALESCE(public.resolve_user_role(p.id), 'fan') <> 'admin'
    AND (
      q.term = ''
      OR position(q.term in lower(p.username)) > 0
      OR position(q.term in lower(coalesce(p.nombre, ''))) > 0
    )
  ORDER BY
    CASE WHEN lower(p.username) = q.term THEN 0 ELSE 1 END,
    p.nombre NULLS LAST,
    p.username
  LIMIT (SELECT lim FROM q);
$$;

REVOKE ALL ON FUNCTION public.search_public_profiles(TEXT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_public_profiles(TEXT, INT) TO anon, authenticated;

-- Verificación: no debe salir ningún admin
SELECT username, role
FROM public.search_public_profiles('', 50)
ORDER BY username;
