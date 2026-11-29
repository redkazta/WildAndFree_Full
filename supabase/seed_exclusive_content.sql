-- =====================================================
-- Wild Gvng — Contenido exclusivo de prueba
-- Ejecutar en el SQL Editor de Supabase.
--
-- Deja dos artistas CON contenido exclusivo publicado:
--   · axelanistrox  (3 items: video, audio y download gratis)
--   · rulishergx    (2 items: video y download)
--
-- Deja artistas SIN contenido para comparar (el candado debe ocultarse):
--   · jangelcastanedap
--   · jangelcastanedaperez
--   · angel
--
-- IDs deterministas: se puede correr varias veces sin duplicar.
-- =====================================================

INSERT INTO public.exclusive_content (
  id, user_id, title, description, content_type,
  file_url, preview_url, token_price, status, created_at, updated_at
)
SELECT
  md5('wg-exclusive:' || v.username || ':' || v.n)::uuid,
  p.id,
  v.title,
  v.description,
  v.content_type,
  v.file_url,
  v.preview_url,
  v.token_price,
  'published',
  NOW() - (v.n || ' days')::interval,
  NOW()
FROM (
  VALUES
    ('axelanistrox', 1,
     'Backstage: sesión de fotos',
     'Detrás de cámaras del shoot oficial. Video completo sin cortes.',
     'video',
     'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
     'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=900&q=80',
     25),
    ('axelanistrox', 2,
     'Freestyle exclusivo — La Laguna',
     'Toma cruda de estudio, solo para la crew.',
     'audio',
     'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
     'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?w=900&q=80',
     15),
    ('axelanistrox', 3,
     'Pack de wallpapers Wild',
     'Descarga gratuita: 6 wallpapers en alta resolución.',
     'download',
     'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
     'https://images.unsplash.com/photo-1493225255756-d9584f8606e9?w=900&q=80',
     0),
    ('rulishergx', 1,
     'Ensayo completo en el estudio',
     'Sesión de ensayo grabada completa. 18 minutos.',
     'video',
     'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
     'https://images.unsplash.com/photo-1524368535928-5b5e00ddc76b?w=900&q=80',
     20),
    ('rulishergx', 2,
     'Beat pack "Concreto"',
     '5 beats en WAV listos para escribir.',
     'download',
     'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
     'https://images.unsplash.com/photo-1571330735066-03aaa9429d89?w=900&q=80',
     10)
) AS v(username, n, title, description, content_type, file_url, preview_url, token_price)
JOIN public.profiles p ON p.username = v.username
ON CONFLICT (id) DO UPDATE
  SET title = EXCLUDED.title,
      description = EXCLUDED.description,
      content_type = EXCLUDED.content_type,
      file_url = EXCLUDED.file_url,
      preview_url = EXCLUDED.preview_url,
      token_price = EXCLUDED.token_price,
      status = 'published',
      updated_at = NOW();

-- Verificación: quién tiene candado y quién no
SELECT
  p.username,
  count(ec.id) FILTER (WHERE ec.status = 'published') AS exclusivos_publicados
FROM public.profiles p
LEFT JOIN public.exclusive_content ec ON ec.user_id = p.id
WHERE p.username IN ('axelanistrox', 'rulishergx', 'jangelcastanedap')
GROUP BY p.username
ORDER BY p.username;
