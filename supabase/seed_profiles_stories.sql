-- =====================================================
-- SEED: información de ejemplo para TODOS los usuarios
-- - Completa nombre, usuario, avatar, bio y ubicación
-- - Crea 3 historias y 2 destacadas por usuario
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente: no duplica historias ni destacadas.
-- =====================================================

DO $$
DECLARE
  r RECORD;
  i INTEGER := 0;
  v_base TEXT;
  v_username TEXT;
  v_avatar TEXT;
  v_bio TEXT;
  v_hl UUID;
  avatars TEXT[] := ARRAY[
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=240&h=240&fit=crop&q=80',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=240&h=240&fit=crop&q=80',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=240&h=240&fit=crop&q=80',
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=240&h=240&fit=crop&q=80',
    'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=240&h=240&fit=crop&q=80',
    'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=240&h=240&fit=crop&q=80'
  ];
  bios TEXT[] := ARRAY[
    'Freestyler de Torreón. La calle es el escenario y la rima la única ley. Crew: @redkazta y @axelanistrox.',
    'Productor y beatmaker. Buscando texturas nuevas para la Banda Salvaje. En el estudio con @redkazta.',
    'Miembro de Wild Gvng. Amor por el hip-hop y la cultura underground. Escucha a @axelanistrox.',
    'Escribo lo que otros callan. La pluma también es un arma. Con @angel en el mic.',
    'Del barrio para el mundo. Si no es real, no cuenta. Siempre con @redkazta.',
    'Fan de la vieja escuela, aquí por la música y la crew. Siguiendo a @jangelcastanedap.'
  ];
  story_imgs TEXT[] := ARRAY[
    'https://images.unsplash.com/photo-1516280440614-37939bbacd81?w=700&q=80',
    'https://images.unsplash.com/photo-1493225255756-d9584f8606e9?w=700&q=80',
    'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=700&q=80',
    'https://images.unsplash.com/photo-1524368535928-5b5e00ddc76b?w=700&q=80',
    'https://images.unsplash.com/photo-1514320291840-2e0a9bf2a9ae?w=700&q=80',
    'https://images.unsplash.com/photo-1571330735066-03aaa9429d89?w=700&q=80'
  ];
  post_imgs TEXT[] := ARRAY[
    'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1524650359799-842906ca1c06?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1516280440614-37939bbacd81?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1524368535928-5b5e00ddc76b?w=800&h=800&fit=crop&q=80'
  ];
  post_contents TEXT[] := ARRAY[
    'Nueva fecha confirmada. Nos vemos en la calle. #WildGvng',
    'En el estudio cocinando lo que viene. #WildGvngMX',
    'Drop de la semana. Escúchalo ya. #WildGvng',
    'Gracias a la crew por el apoyo. Esto apenas empieza.',
    'Behind the scenes del último video. #Torreón',
    'Si no es real, no cuenta. #WildGvngMX'
  ];
BEGIN
  FOR r IN
    SELECT p.id, p.nombre, p.username, p.bio, p.avatar_url, p.ubicacion,
           u.email, u.raw_user_meta_data AS meta
    FROM public.profiles p
    LEFT JOIN auth.users u ON u.id = p.id
    ORDER BY p.created_at NULLS FIRST
  LOOP
    i := i + 1;

    -- Nombre
    IF r.nombre IS NULL OR BTRIM(r.nombre) = '' THEN
      v_base := COALESCE(
        NULLIF(BTRIM(r.meta->>'nombre'), ''),
        NULLIF(BTRIM(r.meta->>'full_name'), ''),
        NULLIF(BTRIM(r.meta->>'name'), ''),
        NULLIF(split_part(COALESCE(r.email, ''), '@', 1), ''),
        'Wild Member'
      );
      UPDATE public.profiles SET nombre = initcap(v_base) WHERE id = r.id;
    END IF;

    -- Usuario
    IF r.username IS NULL OR BTRIM(r.username) = '' THEN
      v_base := COALESCE(
        NULLIF(BTRIM(r.meta->>'username'), ''),
        NULLIF(split_part(COALESCE(r.email, ''), '@', 1), ''),
        'wild' || left(r.id::text, 6)
      );
      v_username := lower(regexp_replace(v_base, '[^a-zA-Z0-9._-]', '', 'g'));
      IF v_username = '' THEN
        v_username := 'wild' || left(r.id::text, 6);
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.profiles
        WHERE lower(username) = v_username AND id <> r.id
      ) THEN
        v_username := v_username || '_' || left(r.id::text, 4);
      END IF;
      UPDATE public.profiles SET username = v_username WHERE id = r.id;
    END IF;

    -- Avatar
    IF r.avatar_url IS NULL OR BTRIM(r.avatar_url) = '' THEN
      v_avatar := avatars[((i - 1) % array_length(avatars, 1)) + 1];
      UPDATE public.profiles SET avatar_url = v_avatar WHERE id = r.id;
    END IF;

    -- Bio
    IF r.bio IS NULL OR BTRIM(r.bio) = '' THEN
      v_bio := bios[((i - 1) % array_length(bios, 1)) + 1];
      UPDATE public.profiles SET bio = v_bio WHERE id = r.id;
    END IF;

    -- Ubicación
    IF r.ubicacion IS NULL OR BTRIM(r.ubicacion) = '' THEN
      UPDATE public.profiles SET ubicacion = 'Torreón, Coahuila' WHERE id = r.id;
    END IF;

    -- Publicaciones de ejemplo (4 por usuario, solo si no tiene ninguna)
    IF NOT EXISTS (SELECT 1 FROM public.crew_posts WHERE author_id = r.id) THEN
      INSERT INTO public.crew_posts (author_id, content, image_url, post_type, status, published_at)
      VALUES
        (r.id,
         post_contents[((i - 1) % array_length(post_contents, 1)) + 1],
         post_imgs[((i - 1) % array_length(post_imgs, 1)) + 1],
         'general', 'published', NOW() - INTERVAL '8 days'),
        (r.id,
         post_contents[(i % array_length(post_contents, 1)) + 1],
         post_imgs[(i % array_length(post_imgs, 1)) + 1],
         'general', 'published', NOW() - INTERVAL '5 days'),
        (r.id,
         post_contents[((i + 1) % array_length(post_contents, 1)) + 1],
         post_imgs[((i + 1) % array_length(post_imgs, 1)) + 1],
         'promotion', 'published', NOW() - INTERVAL '2 days'),
        (r.id,
         post_contents[((i + 2) % array_length(post_contents, 1)) + 1],
         post_imgs[((i + 2) % array_length(post_imgs, 1)) + 1],
         'announcement', 'published', NOW() - INTERVAL '6 hours');
    END IF;

    -- Historias (3 por usuario)
    IF NOT EXISTS (SELECT 1 FROM public.stories WHERE user_id = r.id) THEN
      INSERT INTO public.stories (user_id, media_url, created_at) VALUES
        (r.id, story_imgs[((i - 1) % array_length(story_imgs, 1)) + 1], NOW() - INTERVAL '3 days'),
        (r.id, story_imgs[(i % array_length(story_imgs, 1)) + 1], NOW() - INTERVAL '2 days'),
        (r.id, story_imgs[((i + 1) % array_length(story_imgs, 1)) + 1], NOW() - INTERVAL '1 day');
    END IF;

    -- Destacadas (2 por usuario)
    IF NOT EXISTS (SELECT 1 FROM public.highlights WHERE user_id = r.id) THEN
      -- Destacada 1: Shows (historias 1 y 2)
      INSERT INTO public.highlights (user_id, title, cover_url)
      SELECT r.id, 'Shows', s.media_url
      FROM public.stories s
      WHERE s.user_id = r.id
      ORDER BY s.created_at ASC
      LIMIT 1
      RETURNING id INTO v_hl;

      IF v_hl IS NOT NULL THEN
        INSERT INTO public.highlight_stories (highlight_id, story_id, position)
        SELECT v_hl, id, (row_number() OVER (ORDER BY created_at))::int - 1
        FROM (
          SELECT id, created_at
          FROM public.stories
          WHERE user_id = r.id
          ORDER BY created_at ASC
          LIMIT 2
        ) s;
      END IF;

      -- Destacada 2: Estudio (historias 2 y 3)
      v_hl := NULL;
      INSERT INTO public.highlights (user_id, title, cover_url)
      SELECT r.id, 'Estudio', s.media_url
      FROM public.stories s
      WHERE s.user_id = r.id
      ORDER BY s.created_at DESC
      LIMIT 1
      RETURNING id INTO v_hl;

      IF v_hl IS NOT NULL THEN
        INSERT INTO public.highlight_stories (highlight_id, story_id, position)
        SELECT v_hl, id, (row_number() OVER (ORDER BY created_at))::int - 1
        FROM (
          SELECT id, created_at
          FROM public.stories
          WHERE user_id = r.id
          ORDER BY created_at DESC
          LIMIT 2
        ) s;
      END IF;
    END IF;
  END LOOP;
END $$;

-- Bios del seed: agrega las menciones @usuario solo si la bio sigue intacta
-- (no pisa bios que el usuario ya personalizó).
UPDATE public.profiles p
SET bio = v.nueva
FROM (VALUES
  ('Freestyler de Torreón. La calle es el escenario y la rima la única ley.',
   'Freestyler de Torreón. La calle es el escenario y la rima la única ley. Crew: @redkazta y @axelanistrox.'),
  ('Productor y beatmaker. Buscando texturas nuevas para la Banda Salvaje.',
   'Productor y beatmaker. Buscando texturas nuevas para la Banda Salvaje. En el estudio con @redkazta.'),
  ('Miembro de Wild Gvng. Amor por el hip-hop y la cultura underground.',
   'Miembro de Wild Gvng. Amor por el hip-hop y la cultura underground. Escucha a @axelanistrox.'),
  ('Escribo lo que otros callan. La pluma también es un arma.',
   'Escribo lo que otros callan. La pluma también es un arma. Con @angel en el mic.'),
  ('Del barrio para el mundo. Si no es real, no cuenta.',
   'Del barrio para el mundo. Si no es real, no cuenta. Siempre con @redkazta.'),
  ('Fan de la vieja escuela, aquí por la música y la crew.',
   'Fan de la vieja escuela, aquí por la música y la crew. Siguiendo a @jangelcastanedap.')
) AS v(vieja, nueva)
WHERE p.bio = v.vieja;

-- Refuerzo: más historias, destacadas y publicaciones de ejemplo
DO $$
DECLARE
  r RECORD;
  i INTEGER := 0;
  v_hl UUID;
  more_story_imgs TEXT[] := ARRAY[
    'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=700&q=80',
    'https://images.unsplash.com/photo-1506157786151-b8491531f063?w=700&q=80',
    'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=700&q=80'
  ];
  more_post_imgs TEXT[] := ARRAY[
    'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1493676304819-0d7a8d026dcf?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1521337581100-8ca9a73a5f79?w=800&h=800&fit=crop&q=80'
  ];
  more_posts TEXT[] := ARRAY[
    'Ensayo abierto para la crew. Nos vemos el viernes. #WildGvng',
    'Nuevas fechas y nuevo merch en camino. #WildGvngMX',
    'Con @redkazta y @axelanistrox en el estudio. #Torreón',
    'Gracias por el apoyo en el último show. #BandaSalvaje'
  ];
BEGIN
  FOR r IN SELECT id FROM public.profiles ORDER BY created_at LOOP
    i := i + 1;

    -- 3 historias extra (hasta 6 por usuario)
    IF (SELECT count(*) FROM public.stories WHERE user_id = r.id) < 6 THEN
      INSERT INTO public.stories (user_id, media_url, created_at) VALUES
        (r.id, more_story_imgs[((i - 1) % 3) + 1], NOW() - INTERVAL '30 hours'),
        (r.id, more_story_imgs[(i % 3) + 1], NOW() - INTERVAL '18 hours'),
        (r.id, more_story_imgs[((i + 1) % 3) + 1], NOW() - INTERVAL '4 hours');
    END IF;

    -- 4 publicaciones extra (hasta 8 por usuario)
    IF (SELECT count(*) FROM public.crew_posts WHERE author_id = r.id) < 8 THEN
      INSERT INTO public.crew_posts (author_id, content, image_url, post_type, status, published_at) VALUES
        (r.id, more_posts[((i - 1) % 4) + 1], more_post_imgs[((i - 1) % 4) + 1], 'general', 'published', NOW() - INTERVAL '20 days'),
        (r.id, more_posts[(i % 4) + 1], more_post_imgs[(i % 4) + 1], 'general', 'published', NOW() - INTERVAL '15 days'),
        (r.id, more_posts[((i + 1) % 4) + 1], more_post_imgs[((i + 1) % 4) + 1], 'promotion', 'published', NOW() - INTERVAL '10 days'),
        (r.id, more_posts[((i + 2) % 4) + 1], more_post_imgs[((i + 2) % 4) + 1], 'announcement', 'published', NOW() - INTERVAL '3 days');
    END IF;

    -- Destacadas extra: Backstage
    IF NOT EXISTS (SELECT 1 FROM public.highlights WHERE user_id = r.id AND title = 'Backstage') THEN
      v_hl := NULL;
      INSERT INTO public.highlights (user_id, title, cover_url)
      SELECT r.id, 'Backstage', s.media_url
      FROM public.stories s
      WHERE s.user_id = r.id
      ORDER BY s.created_at ASC
      OFFSET 1 LIMIT 1
      RETURNING id INTO v_hl;

      IF v_hl IS NOT NULL THEN
        INSERT INTO public.highlight_stories (highlight_id, story_id, position)
        SELECT v_hl, id, (row_number() OVER (ORDER BY created_at))::int - 1
        FROM (
          SELECT id, created_at FROM public.stories
          WHERE user_id = r.id
          ORDER BY created_at ASC
          OFFSET 1 LIMIT 2
        ) s;
      END IF;
    END IF;

    -- Destacadas extra: Crew
    IF NOT EXISTS (SELECT 1 FROM public.highlights WHERE user_id = r.id AND title = 'Crew') THEN
      v_hl := NULL;
      INSERT INTO public.highlights (user_id, title, cover_url)
      SELECT r.id, 'Crew', s.media_url
      FROM public.stories s
      WHERE s.user_id = r.id
      ORDER BY s.created_at DESC
      LIMIT 1
      RETURNING id INTO v_hl;

      IF v_hl IS NOT NULL THEN
        INSERT INTO public.highlight_stories (highlight_id, story_id, position)
        SELECT v_hl, id, (row_number() OVER (ORDER BY created_at))::int - 1
        FROM (
          SELECT id, created_at FROM public.stories
          WHERE user_id = r.id
          ORDER BY created_at DESC
          LIMIT 2
        ) s;
      END IF;
    END IF;
  END LOOP;
END $$;

-- Un álbum de ejemplo por usuario para probar el indicador de fotos
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'crew_posts'
      AND column_name = 'image_urls'
  ) THEN
    UPDATE public.crew_posts AS cp
    SET image_urls = ARRAY[
      cp.image_url,
      'https://images.unsplash.com/photo-1493676304819-0d7a8d026dcf?w=800&h=800&fit=crop&q=80'
    ]
    WHERE cp.id IN (
      SELECT DISTINCT ON (author_id) id
      FROM public.crew_posts
      WHERE image_url IS NOT NULL
        AND image_urls IS NULL
      ORDER BY author_id, published_at DESC NULLS LAST
    );
  END IF;
END $$;

-- Refuerzo 2: hasta 12 publicaciones y 6 destacadas por usuario
DO $$
DECLARE
  r RECORD;
  i INTEGER := 0;
  v_hl UUID;
  extra_post_imgs TEXT[] := ARRAY[
    'https://images.unsplash.com/photo-1506157786151-b8491531f063?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1571330735066-03aaa9429d89?w=800&h=800&fit=crop&q=80',
    'https://images.unsplash.com/photo-1493225255756-d9584f8606e9?w=800&h=800&fit=crop&q=80'
  ];
  extra_posts TEXT[] := ARRAY[
    'De gira con la crew. Próxima parada: la calle. #WildGvng',
    'Freestyle de madrugada, sin filtro. #BandaSalvaje',
    'Nuevo drop en el canal. Dale play. #WildGvngMX',
    'Lo que viene se cocina lento. #Torreón'
  ];
BEGIN
  FOR r IN SELECT id FROM public.profiles ORDER BY created_at LOOP
    i := i + 1;

    -- 4 publicaciones extra (hasta 12 por usuario)
    IF (SELECT count(*) FROM public.crew_posts WHERE author_id = r.id) < 12 THEN
      INSERT INTO public.crew_posts (author_id, content, image_url, post_type, status, published_at) VALUES
        (r.id, extra_posts[((i - 1) % 4) + 1], extra_post_imgs[((i - 1) % 4) + 1], 'general', 'published', NOW() - INTERVAL '40 days'),
        (r.id, extra_posts[(i % 4) + 1], extra_post_imgs[(i % 4) + 1], 'general', 'published', NOW() - INTERVAL '32 days'),
        (r.id, extra_posts[((i + 1) % 4) + 1], extra_post_imgs[((i + 1) % 4) + 1], 'promotion', 'published', NOW() - INTERVAL '26 days'),
        (r.id, extra_posts[((i + 2) % 4) + 1], extra_post_imgs[((i + 2) % 4) + 1], 'general', 'published', NOW() - INTERVAL '24 days');
    END IF;

    -- Destacada extra: Freestyle
    IF NOT EXISTS (SELECT 1 FROM public.highlights WHERE user_id = r.id AND title = 'Freestyle') THEN
      v_hl := NULL;
      INSERT INTO public.highlights (user_id, title, cover_url)
      SELECT r.id, 'Freestyle', s.media_url
      FROM public.stories s
      WHERE s.user_id = r.id
      ORDER BY s.created_at ASC
      OFFSET 2 LIMIT 1
      RETURNING id INTO v_hl;

      IF v_hl IS NOT NULL THEN
        INSERT INTO public.highlight_stories (highlight_id, story_id, position)
        SELECT v_hl, id, (row_number() OVER (ORDER BY created_at))::int - 1
        FROM (
          SELECT id, created_at FROM public.stories
          WHERE user_id = r.id
          ORDER BY created_at ASC
          OFFSET 2 LIMIT 2
        ) s;
      END IF;
    END IF;

    -- Destacada extra: Ciudad
    IF NOT EXISTS (SELECT 1 FROM public.highlights WHERE user_id = r.id AND title = 'Ciudad') THEN
      v_hl := NULL;
      INSERT INTO public.highlights (user_id, title, cover_url)
      SELECT r.id, 'Ciudad', s.media_url
      FROM public.stories s
      WHERE s.user_id = r.id
      ORDER BY s.created_at ASC
      OFFSET 3 LIMIT 1
      RETURNING id INTO v_hl;

      IF v_hl IS NOT NULL THEN
        INSERT INTO public.highlight_stories (highlight_id, story_id, position)
        SELECT v_hl, id, (row_number() OVER (ORDER BY created_at))::int - 1
        FROM (
          SELECT id, created_at FROM public.stories
          WHERE user_id = r.id
          ORDER BY created_at ASC
          OFFSET 3 LIMIT 2
        ) s;
      END IF;
    END IF;
  END LOOP;
END $$;

-- Verificación
SELECT
  (SELECT count(*) FROM public.profiles) AS perfiles,
  (SELECT count(*) FROM public.crew_posts) AS publicaciones,
  (SELECT count(*) FROM public.stories) AS historias,
  (SELECT count(*) FROM public.highlights) AS destacadas,
  (SELECT count(*) FROM public.highlight_stories) AS historias_en_destacadas;
