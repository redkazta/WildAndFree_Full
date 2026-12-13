-- =====================================================
-- Wild Gvng — Podcasts, Honor and Free y Ascensión (ERP solo admin)
-- Ejecutar en el SQL Editor de Supabase o con run-single-migration.cjs.
-- Idempotente. Las tablas nacen VACÍAS (sin seeds).
-- =====================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 0) Helper admin canónico (resolve_user_role vive en 20261130)
CREATE OR REPLACE FUNCTION public.is_admin_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.resolve_user_role(auth.uid()) = 'admin';
$$;

GRANT EXECUTE ON FUNCTION public.is_admin_user() TO authenticated;

-- =====================================================
-- 1) PODCASTS
-- =====================================================
CREATE TABLE IF NOT EXISTS public.podcast_episodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  host TEXT,
  audio_url TEXT,
  spotify_id TEXT,
  spotify_url TEXT,
  cover_url TEXT,
  duration TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  episode_number INTEGER,
  season TEXT,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  is_seed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT podcast_episodes_source_check
    CHECK (audio_url IS NOT NULL OR spotify_id IS NOT NULL OR spotify_url IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS podcast_episodes_public_idx
  ON public.podcast_episodes(published_at DESC)
  WHERE is_published;

CREATE TABLE IF NOT EXISTS public.podcast_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  hero_kicker TEXT,
  hero_title TEXT,
  hero_subtitle TEXT,
  booth_label TEXT,
  booth_signal TEXT,
  studio_title TEXT,
  studio_lead TEXT,
  studio_text TEXT,
  studio_image_1 TEXT,
  studio_image_2 TEXT,
  studio_image_3 TEXT,
  stat_episodes_value TEXT,
  stat_listeners_value TEXT,
  stat_streaming_value TEXT,
  quote_text TEXT,
  quote_author TEXT,
  quote_episode TEXT,
  quote_avatar_url TEXT,
  cta_title TEXT,
  cta_text TEXT,
  cta_primary_label TEXT,
  cta_primary_url TEXT,
  cta_whatsapp_label TEXT,
  cta_whatsapp_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.podcast_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.podcast_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.podcast_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.podcast_episodes, public.podcast_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.podcast_episodes, public.podcast_settings TO authenticated;

DROP POLICY IF EXISTS "Public read published podcast episodes" ON public.podcast_episodes;
CREATE POLICY "Public read published podcast episodes" ON public.podcast_episodes
  FOR SELECT TO public
  USING (is_published = TRUE);

DROP POLICY IF EXISTS "Admin manage podcast episodes" ON public.podcast_episodes;
CREATE POLICY "Admin manage podcast episodes" ON public.podcast_episodes
  FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Public read podcast settings" ON public.podcast_settings;
CREATE POLICY "Public read podcast settings" ON public.podcast_settings
  FOR SELECT TO public
  USING (id = 1);

DROP POLICY IF EXISTS "Admin manage podcast settings" ON public.podcast_settings;
CREATE POLICY "Admin manage podcast settings" ON public.podcast_settings
  FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

-- =====================================================
-- 2) HONOR AND FREE
-- =====================================================
CREATE TABLE IF NOT EXISTS public.honor_standings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season TEXT NOT NULL DEFAULT '2026',
  freestyler_id UUID REFERENCES public.freestylers(id) ON DELETE SET NULL,
  slug TEXT,
  display_name TEXT NOT NULL,
  origin TEXT,
  image_url TEXT,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  kos INTEGER NOT NULL DEFAULT 0 CHECK (kos >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_seed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS honor_standings_season_slug_idx
  ON public.honor_standings(season, slug)
  WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS honor_standings_public_idx
  ON public.honor_standings(season, points DESC, sort_order ASC)
  WHERE is_active;

CREATE TABLE IF NOT EXISTS public.honor_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  season_label TEXT,
  title TEXT,
  subtitle TEXT,
  empty_title TEXT,
  empty_text TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.honor_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.honor_standings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.honor_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.honor_standings, public.honor_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.honor_standings, public.honor_settings TO authenticated;

DROP POLICY IF EXISTS "Public read active honor standings" ON public.honor_standings;
CREATE POLICY "Public read active honor standings" ON public.honor_standings
  FOR SELECT TO public
  USING (is_active = TRUE);

DROP POLICY IF EXISTS "Admin manage honor standings" ON public.honor_standings;
CREATE POLICY "Admin manage honor standings" ON public.honor_standings
  FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Public read honor settings" ON public.honor_settings;
CREATE POLICY "Public read honor settings" ON public.honor_settings
  FOR SELECT TO public
  USING (id = 1);

DROP POLICY IF EXISTS "Admin manage honor settings" ON public.honor_settings;
CREATE POLICY "Admin manage honor settings" ON public.honor_settings
  FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

-- =====================================================
-- 3) ASCENSIÓN
-- =====================================================
CREATE TABLE IF NOT EXISTS public.ascension_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season TEXT NOT NULL DEFAULT '2026',
  event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  freestyler_id UUID REFERENCES public.freestylers(id) ON DELETE SET NULL,
  slug TEXT,
  display_name TEXT NOT NULL,
  qualifier_from TEXT,
  qualified_on DATE,
  image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_seed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ascension_participants_season_order_idx
  ON public.ascension_participants(season, sort_order)
  WHERE sort_order > 0;

CREATE UNIQUE INDEX IF NOT EXISTS ascension_participants_season_slug_idx
  ON public.ascension_participants(season, slug)
  WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS ascension_participants_public_idx
  ON public.ascension_participants(season, sort_order ASC)
  WHERE is_active;

CREATE TABLE IF NOT EXISTS public.ascension_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  kicker TEXT,
  title TEXT,
  subtitle TEXT,
  starts_at TIMESTAMPTZ,
  event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  ticket_url TEXT,
  ticket_label TEXT DEFAULT 'Comprar entradas',
  empty_title TEXT,
  empty_text TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.ascension_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.ascension_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ascension_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.ascension_participants, public.ascension_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.ascension_participants, public.ascension_settings TO authenticated;

DROP POLICY IF EXISTS "Public read active ascension participants" ON public.ascension_participants;
CREATE POLICY "Public read active ascension participants" ON public.ascension_participants
  FOR SELECT TO public
  USING (is_active = TRUE);

DROP POLICY IF EXISTS "Admin manage ascension participants" ON public.ascension_participants;
CREATE POLICY "Admin manage ascension participants" ON public.ascension_participants
  FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Public read ascension settings" ON public.ascension_settings;
CREATE POLICY "Public read ascension settings" ON public.ascension_settings
  FOR SELECT TO public
  USING (id = 1);

DROP POLICY IF EXISTS "Admin manage ascension settings" ON public.ascension_settings;
CREATE POLICY "Admin manage ascension settings" ON public.ascension_settings
  FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

-- =====================================================
-- 4) PERMISOS (solo admin; staff NO recibe estos)
-- =====================================================
INSERT INTO public.permissions (name, description, module) VALUES
  ('podcasts.manage', 'Gestionar podcasts y textos de la página', 'podcasts'),
  ('honor.manage', 'Gestionar ranking Honor and Free', 'honor'),
  ('ascension.manage', 'Gestionar roster y textos de Ascensión', 'ascension')
ON CONFLICT (name) DO UPDATE SET
  description = EXCLUDED.description,
  module = EXCLUDED.module;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r, public.permissions p
WHERE r.name = 'admin'
  AND p.name IN ('podcasts.manage', 'honor.manage', 'ascension.manage')
ON CONFLICT DO NOTHING;

-- =====================================================
-- 5) VERIFICACIÓN (debe salir todo en 0 al aplicar por primera vez)
-- =====================================================
SELECT
  (SELECT count(*) FROM public.podcast_episodes) AS podcast_episodes,
  (SELECT count(*) FROM public.podcast_settings) AS podcast_settings_rows,
  (SELECT count(*) FROM public.honor_standings) AS honor_rows,
  (SELECT count(*) FROM public.honor_settings) AS honor_settings_rows,
  (SELECT count(*) FROM public.ascension_participants) AS ascension_rows,
  (SELECT count(*) FROM public.ascension_settings) AS ascension_settings_rows;
