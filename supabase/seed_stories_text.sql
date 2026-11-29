-- =====================================================
-- Historias de ejemplo (texto) para todos los usuarios
-- Requiere 20261129_stories_text.sql
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente: no duplica si el usuario ya tiene historias de texto.
-- =====================================================

DO $$
DECLARE
  r RECORD;
  i INTEGER := 0;
  v_hl UUID;
  v_cover TEXT;
  textos TEXT[] := ARRAY[
    'Hoy hay ensayo. La crew no descansa. 🔥',
    'Nuevo beat en camino. 🎧',
    'Gracias por el apoyo de siempre. 🤘',
    'En la calle se escribe la historia. ✍️',
    'Próximo show confirmado. 👀',
    'Somos Wild Gvng. 🐺'
  ];
  fondos TEXT[] := ARRAY[
    'linear-gradient(135deg, #C98300, #8A0303)',
    'linear-gradient(135deg, #111111, #C98300)',
    'linear-gradient(135deg, #8A0303, #111111)',
    'linear-gradient(135deg, #C98300, #111111)',
    'linear-gradient(135deg, #111111, #8A0303)',
    'linear-gradient(135deg, #C98300, #FFD700)'
  ];
BEGIN
  FOR r IN SELECT id FROM public.profiles ORDER BY created_at LOOP
    i := i + 1;

    IF NOT EXISTS (
      SELECT 1 FROM public.stories
      WHERE user_id = r.id AND text_content IS NOT NULL
    ) THEN
      INSERT INTO public.stories (user_id, media_url, text_content, background, created_at, expires_at)
      VALUES
        (r.id, NULL, textos[((i - 1) % 6) + 1], fondos[((i - 1) % 6) + 1],
         NOW() - INTERVAL '3 hours', NOW() + INTERVAL '21 hours'),
        (r.id, NULL, textos[(i % 6) + 1], fondos[(i % 6) + 1],
         NOW() - INTERVAL '1 hour', NOW() + INTERVAL '23 hours');

      SELECT s.media_url INTO v_cover
      FROM public.stories s
      WHERE s.user_id = r.id AND s.media_url IS NOT NULL
      ORDER BY s.created_at DESC
      LIMIT 1;

      IF NOT EXISTS (
        SELECT 1 FROM public.highlights
        WHERE user_id = r.id AND title = 'Notas'
      ) THEN
        INSERT INTO public.highlights (user_id, title, cover_url)
        VALUES (r.id, 'Notas', v_cover)
        RETURNING id INTO v_hl;

        INSERT INTO public.highlight_stories (highlight_id, story_id, position)
        SELECT v_hl, id, (row_number() OVER (ORDER BY created_at))::int - 1
        FROM (
          SELECT id, created_at
          FROM public.stories
          WHERE user_id = r.id AND text_content IS NOT NULL
          ORDER BY created_at ASC
          LIMIT 2
        ) s
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END LOOP;
END $$;

-- Verificación
SELECT
  (SELECT count(*) FROM public.stories WHERE text_content IS NOT NULL) AS historias_texto,
  (SELECT count(*) FROM public.highlights WHERE title = 'Notas') AS destacadas_notas;
