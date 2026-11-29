-- =====================================================
-- Diagnóstico de roles y tags
-- Ejecutar en el SQL Editor de Supabase.
-- Solo lectura (la corrección está comentada al final).
-- =====================================================

-- 1) Rol real por usuario: user_roles manda sobre profiles.role
SELECT
  p.id,
  p.username,
  p.nombre,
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

-- 2) Tags personalizados por usuario
SELECT
  p.username,
  COALESCE(string_agg(t.name, ', ' ORDER BY t.name), '—') AS tags
FROM public.profiles p
LEFT JOIN public.user_has_tags uht ON uht.user_id = p.id
LEFT JOIN public.tags t ON t.id = uht.tag_id
GROUP BY p.id, p.username
ORDER BY p.username;

-- 3) Roles disponibles
SELECT id, name, internal_name, public.role_key(name) AS clave_canonica
FROM public.roles
ORDER BY name;

-- 4) Verificación puntual del usuario llamado 'admin'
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
WHERE lower(p.username) = 'admin';

-- =====================================================
-- CORRECCIÓN
-- Ya no hace falta hacer nada a mano: ejecuta
--   supabase/migrations/20261130_role_resolution.sql
-- que normaliza roles, arregla profiles.role y abre la lectura pública.
-- =====================================================

-- 5) Políticas de lectura (deben existir tras la migración)
SELECT tablename, policyname, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('user_roles', 'roles', 'user_has_tags', 'tags')
ORDER BY tablename;
