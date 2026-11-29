-- =====================================================
-- Wild Gvng — Artistas reales + catálogo de música
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente: se puede correr varias veces.
--
-- 1) Agrega campos de artista al perfil (stage_name, genres, social_links).
-- 2) Crea public.artist_tracks (catálogo real de /musica y del perfil).
-- 3) Asigna el rol Artista a 3 usuarios existentes de ejemplo.
-- 4) Inserta 4 tracks de ejemplo por artista, ligados a su user_id.
-- =====================================================

-- ── 1) Campos de artista en profiles ──
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS stage_name TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS genres TEXT[] DEFAULT '{}';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS social_links JSONB DEFAULT '{}'::jsonb;

-- ── 2) Catálogo de tracks ──
CREATE TABLE IF NOT EXISTS public.artist_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  artist_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  album TEXT,
  duration TEXT,
  cover_url TEXT,
  audio_url TEXT,
  spotify_url TEXT,
  genre TEXT,
  bpm INTEGER,
  musical_key TEXT,
  track_number INTEGER DEFAULT 0,
  is_published BOOLEAN DEFAULT TRUE,
  play_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS artist_tracks_artist_idx
  ON public.artist_tracks(artist_id, track_number);
CREATE INDEX IF NOT EXISTS artist_tracks_published_idx
  ON public.artist_tracks(is_published, created_at DESC);

ALTER TABLE public.artist_tracks ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.artist_tracks TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.artist_tracks TO authenticated;

DROP POLICY IF EXISTS "Artist tracks are public" ON public.artist_tracks;
CREATE POLICY "Artist tracks are public" ON public.artist_tracks
  FOR SELECT TO public
  USING (is_published = TRUE OR artist_id = auth.uid());

DROP POLICY IF EXISTS "Artists manage own tracks" ON public.artist_tracks;
CREATE POLICY "Artists manage own tracks" ON public.artist_tracks
  FOR ALL TO authenticated
  USING (artist_id = auth.uid())
  WITH CHECK (artist_id = auth.uid());

DROP POLICY IF EXISTS "Admins manage artist tracks" ON public.artist_tracks;
CREATE POLICY "Admins manage artist tracks" ON public.artist_tracks
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = auth.uid()
        AND lower(r.name) IN ('admin', 'owner', 'ceo wildgvng')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = auth.uid()
        AND lower(r.name) IN ('admin', 'owner', 'ceo wildgvng')
    )
  );

-- ── 3) Artistas de ejemplo ligados a usuarios existentes ──
UPDATE public.profiles p
SET role = 'artist',
    stage_name = v.stage_name,
    genres = v.genres
FROM (
  VALUES
    ('axelanistrox', 'AXEL ANISTROX', ARRAY['Trap', 'Drill']),
    ('jangelcastanedap', 'JANGEL', ARRAY['Hip Hop', 'Freestyle']),
    ('rulishergx', 'RULISHERGX', ARRAY['Boom Bap', 'Freestyle'])
) AS v(username, stage_name, genres)
WHERE p.username = v.username;

INSERT INTO public.user_roles (user_id, role_id)
SELECT p.id, r.id
FROM public.profiles p
JOIN (
  VALUES ('axelanistrox'), ('jangelcastanedap'), ('rulishergx')
) AS v(username) ON v.username = p.username
CROSS JOIN LATERAL (
  SELECT id
  FROM public.roles
  WHERE lower(name) IN ('artist', 'artista') OR role_key = 'artist'
  ORDER BY CASE WHEN lower(name) = 'artist' THEN 0 ELSE 1 END, id
  LIMIT 1
) r
ON CONFLICT (user_id, role_id) DO NOTHING;

-- ── 4) Tracks de ejemplo ──
DO $$
DECLARE
  a RECORD;
  idx INT := 0;
  i INT;
  t_idx INT;
  titles TEXT[] := ARRAY[
    'Noches de Neón', 'Concreto', 'Flow de Barrio', 'La Laguna',
    'Sin Filtro', 'Calle y Humo', 'Modo Salvaje', 'Peso Pesado',
    'Entre Sombras', 'Ritmo Criminal', 'Vida de Crew', 'Fuego Lento'
  ];
  albums TEXT[] := ARRAY['Vol. 1', 'Sesión de Barrio', 'Mixtape', 'Calle y Humo'];
  covers TEXT[] := ARRAY[
    'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=700&q=80',
    'https://images.unsplash.com/photo-1524368535928-5b5e00ddc76b?w=700&q=80',
    'https://images.unsplash.com/photo-1506157786151-b8491531f063?w=700&q=80',
    'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=700&q=80',
    'https://images.unsplash.com/photo-1493225255756-d9584f8606e9?w=700&q=80',
    'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=700&q=80'
  ];
  audios TEXT[] := ARRAY[
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3',
    'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3'
  ];
  durations TEXT[] := ARRAY['2:45', '3:12', '3:58', '2:58', '3:24', '3:05', '4:01', '2:39'];
  bpms INTEGER[] := ARRAY[88, 95, 120, 140, 100, 130, 85, 110];
  musical_keys TEXT[] := ARRAY['Am', 'Cm', 'Em', 'G', 'Dm', 'F#', 'Bm', 'C#m'];
  genres TEXT[] := ARRAY['Trap', 'Drill', 'Hip Hop', 'Freestyle', 'Boom Bap'];
BEGIN
  FOR a IN
    SELECT p.id, p.username, p.avatar_url
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id
    JOIN public.roles r ON r.id = ur.role_id
    WHERE p.username IN ('axelanistrox', 'jangelcastanedap', 'rulishergx')
      AND (lower(r.name) IN ('artist', 'artista') OR r.role_key = 'artist')
    GROUP BY p.id, p.username, p.avatar_url
    ORDER BY p.username
  LOOP
    idx := idx + 1;

    FOR i IN 1..4 LOOP
      t_idx := ((idx - 1) * 4 + i - 1) % array_length(titles, 1) + 1;

      INSERT INTO public.artist_tracks (
        id, artist_id, title, album, duration, cover_url, audio_url,
        genre, bpm, musical_key, track_number, is_published, play_count, created_at
      )
      VALUES (
        md5(a.id::text || ':artist-track:' || i)::uuid,
        a.id,
        titles[t_idx],
        albums[((idx + i) % array_length(albums, 1)) + 1],
        durations[((idx + i) % array_length(durations, 1)) + 1],
        COALESCE(a.avatar_url, covers[((idx + i) % array_length(covers, 1)) + 1]),
        audios[((idx * 3 + i) % array_length(audios, 1)) + 1],
        genres[((idx + i) % array_length(genres, 1)) + 1],
        bpms[((idx + i) % array_length(bpms, 1)) + 1],
        musical_keys[((idx + i) % array_length(musical_keys, 1)) + 1],
        i,
        TRUE,
        (idx * 137 + i * 53) % 900 + 120,
        NOW() - ((idx * 4 + i) || ' days')::interval
      )
      ON CONFLICT (id) DO UPDATE
        SET title = EXCLUDED.title,
            album = EXCLUDED.album,
            duration = EXCLUDED.duration,
            cover_url = EXCLUDED.cover_url,
            audio_url = EXCLUDED.audio_url,
            genre = EXCLUDED.genre,
            bpm = EXCLUDED.bpm,
            musical_key = EXCLUDED.musical_key,
            track_number = EXCLUDED.track_number,
            is_published = EXCLUDED.is_published,
            play_count = EXCLUDED.play_count,
            updated_at = NOW();
    END LOOP;
  END LOOP;
END $$;

-- ── Verificación ──
SELECT
  p.username,
  p.stage_name,
  p.role,
  count(t.id) AS tracks
FROM public.profiles p
LEFT JOIN public.artist_tracks t
  ON t.artist_id = p.id AND t.is_published = TRUE
WHERE p.role = 'artist'
GROUP BY p.id, p.username, p.stage_name, p.role
ORDER BY p.username;
