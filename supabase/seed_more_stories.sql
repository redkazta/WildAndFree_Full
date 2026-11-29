-- =====================================================
-- Wild Gvng — Más historias + follows para /the-wild-times
-- Ejecutar en el SQL Editor de Supabase.
--
-- 1) Hace que todos sigan a todos (excepto cuentas admin), para que la
--    barra de historias tenga contenido de varias personas.
-- 2) Inserta 3 historias por cada perfil con username (imagen, texto, imagen)
--    usando IDs deterministas: puedes correrlo varias veces sin duplicar.
--    Al volver a correrlo, renueva la expiración a 24 h.
-- =====================================================

-- 1) Follows all-to-all (los admins no reciben follows)
INSERT INTO public.follows (follower_id, following_id)
SELECT a.id, b.id
FROM public.profiles a
CROSS JOIN public.profiles b
WHERE a.id <> b.id
  AND a.username IS NOT NULL
  AND b.username IS NOT NULL
  AND public.resolve_user_role(b.id) <> 'admin'
ON CONFLICT (follower_id, following_id) DO NOTHING;

-- 2) Historias nuevas
DO $$
DECLARE
  p RECORD;
  n INT := 0;
  i INT;
  img_idx INT;
  txt_idx INT;
  imgs TEXT[] := ARRAY[
    'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=700&q=80',
    'https://images.unsplash.com/photo-1524368535928-5b5e00ddc76b?w=700&q=80',
    'https://images.unsplash.com/photo-1506157786151-b8491531f063?w=700&q=80',
    'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=700&q=80',
    'https://images.unsplash.com/photo-1493225255756-d9584f8606e9?w=700&q=80',
    'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=700&q=80',
    'https://images.unsplash.com/photo-1514320291840-2e0a9bf2a9ae?w=700&q=80',
    'https://images.unsplash.com/photo-1571330735066-03aaa9429d89?w=700&q=80'
  ];
  textos TEXT[] := ARRAY[
    'En el estudio 🎙️',
    'Próximo show 🔥',
    'Nuevo drop pronto',
    'Torreón representa',
    'Siempre Wild 🤘',
    'Hoy hay ensayo. La crew no descansa.',
    'En la calle se escribe la historia. ✍️',
    'Gracias por el apoyo de siempre.'
  ];
  fondos TEXT[] := ARRAY[
    'linear-gradient(135deg,#C98300,#8A0303)',
    'linear-gradient(135deg,#111111,#C98300)',
    'linear-gradient(135deg,#8A0303,#111111)',
    'linear-gradient(135deg,#C98300,#e69500)'
  ];
BEGIN
  FOR p IN
    SELECT id
    FROM public.profiles
    WHERE username IS NOT NULL
    ORDER BY created_at
  LOOP
    n := n + 1;

    FOR i IN 1..3 LOOP
      img_idx := ((n * 3 + i) % array_length(imgs, 1)) + 1;
      txt_idx := ((n * 3 + i) % array_length(textos, 1)) + 1;

      INSERT INTO public.stories (
        id, user_id, media_url, text_content, background, created_at, expires_at
      )
      VALUES (
        md5(p.id::text || ':wg-seed-story:' || i)::uuid,
        p.id,
        CASE WHEN i = 2 THEN NULL ELSE imgs[img_idx] END,
        CASE WHEN i = 2 THEN textos[txt_idx] ELSE NULL END,
        CASE WHEN i = 2 THEN fondos[(txt_idx % array_length(fondos, 1)) + 1] ELSE NULL END,
        NOW() - (i || ' hours')::interval,
        NOW() + INTERVAL '24 hours'
      )
      ON CONFLICT (id) DO UPDATE
        SET expires_at = EXCLUDED.expires_at,
            created_at = EXCLUDED.created_at,
            media_url = EXCLUDED.media_url,
            text_content = EXCLUDED.text_content,
            background = EXCLUDED.background;
    END LOOP;
  END LOOP;
END $$;

-- Verificación
SELECT
  (SELECT count(*) FROM public.follows) AS follows_total,
  count(*) FILTER (WHERE expires_at > NOW()) AS historias_activas,
  count(DISTINCT user_id) FILTER (WHERE expires_at > NOW()) AS usuarios_con_historias
FROM public.stories;
