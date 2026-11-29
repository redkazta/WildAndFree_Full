-- =====================================================
-- Wild Gvng — Publicaciones con menciones para todos los perfiles
-- Ejecutar en el SQL Editor de Supabase.
--
-- Crea 2 publicaciones por cada perfil existente, authored por un admin,
-- mencionando al perfil y a otro miembro. Así la pestaña "Etiquetas" de
-- cada usuario tiene contenido y las menciones se pueden abrir/repostear.
-- IDs deterministas: se puede correr varias veces sin duplicar.
-- =====================================================

DO $$
DECLARE
  author_id UUID;
  prof RECORD;
  peer_one TEXT;
  peer_two TEXT;
  n INT := 0;
  i INT;
  post_content TEXT;
BEGIN
  SELECT pr.id INTO author_id
  FROM public.profiles pr
  JOIN public.user_roles ur ON ur.user_id = pr.id
  JOIN public.roles r ON r.id = ur.role_id
  WHERE lower(r.name) IN ('admin', 'owner', 'ceo wildgvng')
  ORDER BY pr.created_at
  LIMIT 1;

  IF author_id IS NULL THEN
    SELECT id INTO author_id FROM public.profiles WHERE username IS NOT NULL ORDER BY created_at LIMIT 1;
  END IF;

  IF author_id IS NULL THEN
    RAISE NOTICE 'No hay perfiles para usar como autor';
    RETURN;
  END IF;

  FOR prof IN
    SELECT id, username FROM public.profiles
    WHERE username IS NOT NULL
    ORDER BY created_at
  LOOP
    peer_one := NULL;
    peer_two := NULL;

    SELECT username INTO peer_one
    FROM public.profiles
    WHERE username IS NOT NULL AND id <> prof.id
    ORDER BY md5(prof.id::text || id::text)
    LIMIT 1;

    SELECT username INTO peer_two
    FROM public.profiles
    WHERE username IS NOT NULL AND id <> prof.id AND username IS DISTINCT FROM peer_one
    ORDER BY md5(id::text || prof.id::text)
    LIMIT 1;

    FOR i IN 1..2 LOOP
      IF i = 1 THEN
        post_content := 'Con @' || prof.username ||
          CASE WHEN peer_one IS NOT NULL THEN ' y @' || peer_one ELSE '' END ||
          ' en la sesión de hoy. #WildGvng';
      ELSE
        post_content := '@' || prof.username ||
          CASE WHEN peer_two IS NOT NULL THEN ' y @' || peer_two ELSE '' END ||
          ' representando en la calle. #Crew';
      END IF;

      INSERT INTO public.crew_posts (
        id, author_id, title, content, post_type, status, published_at, created_at
      )
      VALUES (
        md5('wg-mention-post:' || prof.id::text || ':' || i)::uuid,
        author_id,
        NULL,
        post_content,
        'general',
        'published',
        NOW() - ((n * 2 + i) || ' hours')::interval,
        NOW() - ((n * 2 + i) || ' hours')::interval
      )
      ON CONFLICT (id) DO UPDATE
        SET content = EXCLUDED.content,
            status = 'published',
            published_at = EXCLUDED.published_at;
    END LOOP;

    n := n + 1;
  END LOOP;
END $$;

-- Verificación: publicaciones con menciones y perfiles alcanzados
SELECT
  count(*) FILTER (WHERE content LIKE '%@%') AS posts_con_mencion,
  count(DISTINCT author_id) AS autores
FROM public.crew_posts
WHERE status = 'published';
