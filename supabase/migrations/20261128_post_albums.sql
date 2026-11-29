-- =====================================================
-- Álbumes de fotos en publicaciones (hasta 11 por post)
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
-- =====================================================

ALTER TABLE public.crew_posts
  ADD COLUMN IF NOT EXISTS image_urls TEXT[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.crew_posts'::regclass
      AND conname = 'crew_posts_max_images'
  ) THEN
    ALTER TABLE public.crew_posts
      ADD CONSTRAINT crew_posts_max_images
      CHECK (image_urls IS NULL OR cardinality(image_urls) <= 11);
  END IF;
END $$;

-- Recrear get_crew_feed para devolver image_urls
DROP FUNCTION IF EXISTS public.get_crew_feed(UUID, INTEGER, INTEGER, UUID);

CREATE OR REPLACE FUNCTION public.get_crew_feed(
  p_author_id UUID,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0,
  p_user_id UUID DEFAULT NULL
)
RETURNS TABLE(
  id UUID,
  author_id UUID,
  username TEXT,
  nombre TEXT,
  avatar_url TEXT,
  title TEXT,
  content TEXT,
  image_url TEXT,
  image_urls TEXT[],
  post_type TEXT,
  published_at TIMESTAMPTZ,
  likes_count BIGINT,
  comments_count BIGINT,
  reposts_count BIGINT,
  is_liked BOOLEAN,
  is_reposted BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT
    cp.id,
    cp.author_id,
    p.username,
    p.nombre,
    p.avatar_url,
    cp.title,
    cp.content,
    cp.image_url,
    cp.image_urls,
    cp.post_type,
    cp.published_at,
    COALESCE(l.likes_count, 0)::BIGINT AS likes_count,
    COALESCE(c.comments_count, 0)::BIGINT AS comments_count,
    COALESCE(r.reposts_count, 0)::BIGINT AS reposts_count,
    CASE WHEN p_user_id IS NOT NULL THEN
      EXISTS (SELECT 1 FROM public.wall_likes wl WHERE wl.post_id = cp.id AND wl.user_id = p_user_id)
    ELSE FALSE END AS is_liked,
    CASE WHEN p_user_id IS NOT NULL THEN
      EXISTS (SELECT 1 FROM public.wall_reposts wr WHERE wr.post_id = cp.id AND wr.user_id = p_user_id)
    ELSE FALSE END AS is_reposted
  FROM public.crew_posts cp
  LEFT JOIN public.profiles p ON p.id = cp.author_id
  LEFT JOIN (SELECT post_id, COUNT(*) AS likes_count FROM public.wall_likes GROUP BY post_id) l ON l.post_id = cp.id
  LEFT JOIN (SELECT post_id, COUNT(*) AS comments_count FROM public.wall_comments WHERE deleted_at IS NULL GROUP BY post_id) c ON c.post_id = cp.id
  LEFT JOIN (SELECT post_id, COUNT(*) AS reposts_count FROM public.wall_reposts GROUP BY post_id) r ON r.post_id = cp.id
  WHERE cp.author_id = p_author_id
    AND cp.status = 'published'
  ORDER BY cp.published_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_crew_feed(UUID, INTEGER, INTEGER, UUID) TO authenticated, anon;

SELECT count(*) AS posts_con_album
FROM public.crew_posts
WHERE image_urls IS NOT NULL AND cardinality(image_urls) > 1;
