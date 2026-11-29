-- =====================================================
-- Seguidos (follows) para perfiles públicos
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente: se puede correr varias veces sin duplicar.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.follows (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  follower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT follows_no_self CHECK (follower_id <> following_id),
  UNIQUE (follower_id, following_id)
);

CREATE INDEX IF NOT EXISTS follows_following_idx ON public.follows(following_id);
CREATE INDEX IF NOT EXISTS follows_follower_idx ON public.follows(follower_id);

-- Por si la tabla ya existía (bootstrap viejo) sin el UNIQUE del par:
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.follows'::regclass
      AND c.contype = 'u'
      AND (
        SELECT array_agg(a.attname::text ORDER BY a.attname)
        FROM unnest(c.conkey) AS k(attnum)
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid AND a.attnum = k.attnum
      ) = ARRAY['follower_id', 'following_id']::text[]
  ) THEN
    ALTER TABLE public.follows
      ADD CONSTRAINT follows_pair_unique UNIQUE (follower_id, following_id);
  END IF;
END $$;

ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.follows TO anon, authenticated;
GRANT INSERT, DELETE ON public.follows TO authenticated;

DROP POLICY IF EXISTS "Follows are public" ON public.follows;
CREATE POLICY "Follows are public" ON public.follows FOR SELECT TO public USING (TRUE);

DROP POLICY IF EXISTS "Users manage own follows" ON public.follows;
CREATE POLICY "Users manage own follows" ON public.follows FOR ALL TO authenticated
  USING (auth.uid() = follower_id)
  WITH CHECK (auth.uid() = follower_id);

-- Seed de ejemplo: cada usuario sigue a ~1/3 de los demás.
-- Solo se ejecuta si la tabla está vacía.
INSERT INTO public.follows (follower_id, following_id)
SELECT a.id, b.id
FROM public.profiles a
CROSS JOIN public.profiles b
WHERE a.id <> b.id
  AND NOT EXISTS (SELECT 1 FROM public.follows)
  AND NOT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = b.id
      AND lower(r.name) IN ('admin', 'owner')
  )
  AND (('x' || substr(md5(a.id::text || b.id::text), 1, 8))::bit(32)::bigint % 3) = 0
ON CONFLICT DO NOTHING;

SELECT
  (SELECT count(*) FROM public.follows) AS total_follows,
  (SELECT count(DISTINCT follower_id) FROM public.follows) AS usuarios_que_siguen;
