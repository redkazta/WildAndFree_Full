-- =====================================================
-- Wild Gvng — Seed de historias y notas renovadas
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
--
-- Qué hace:
--   1. Borra TODAS las historias anteriores.
--   2. Limpia TODAS las notas anteriores.
--   3. Crea historias vigentes por artista/crew (expiran en 24 h),
--      incluyendo ejemplos de close friends.
--   4. Crea una nota nueva para cada perfil sembrado.
--
-- Es seguro correrlo varias veces: siempre deja el feed limpio.
-- Requiere 20261212_note_expiry.sql y 20261213_close_friends.sql.
-- =====================================================

BEGIN;

-- 1) Historias anteriores fuera
DELETE FROM public.stories;

-- 2) Notas anteriores fuera
UPDATE public.profiles
SET note = NULL,
    note_updated_at = NULL
WHERE note IS NOT NULL
   OR note_updated_at IS NOT NULL;

-- 3) Historias nuevas (con imagen y caption)
WITH seeds(username, texto, fondo, horas, solo_close, imagen) AS (
  VALUES
    ('axelanistrox', 'Sesión nueva en el estudio 🎙️', 'linear-gradient(135deg,#C98300,#8A0303)', 4, FALSE, 'https://picsum.photos/seed/wg-axel-1/720/1280'),
    ('axelanistrox', '¿Qué track quieren que suelte primero?', 'linear-gradient(135deg,#1a1a1a,#C98300)', 2, FALSE, 'https://picsum.photos/seed/wg-axel-2/720/1280'),
    ('axelanistrox', 'Torreón de noche 🔥', 'linear-gradient(135deg,#8A0303,#1a1a1a)', 1, FALSE, 'https://picsum.photos/seed/wg-axel-3/720/1280'),
    ('axelanistrox', 'Solo para mi close crew 🖤', 'linear-gradient(135deg,#0066FF,#7DD3FC)', 1, TRUE, 'https://picsum.photos/seed/wg-axel-4/720/1280'),

    ('jangelcastanedap', 'En el booth con la crew', 'linear-gradient(135deg,#2b0a0a,#C98300)', 5, FALSE, 'https://picsum.photos/seed/wg-jangel-1/720/1280'),
    ('jangelcastanedap', 'Próximo drop en camino…', 'linear-gradient(135deg,#000000,#8A0303)', 3, FALSE, 'https://picsum.photos/seed/wg-jangel-2/720/1280'),
    ('jangelcastanedap', 'Gracias por el apoyo 🖤', 'linear-gradient(135deg,#1a1a1a,#3a3a3a)', 1, FALSE, 'https://picsum.photos/seed/wg-jangel-3/720/1280'),
    ('jangelcastanedap', 'Close friends, esto va para ustedes', 'linear-gradient(135deg,#0066FF,#7DD3FC)', 1, TRUE, 'https://picsum.photos/seed/wg-jangel-4/720/1280'),

    ('rulishergx', 'Ensayo general 🥊', 'linear-gradient(135deg,#8A0303,#000000)', 6, FALSE, 'https://picsum.photos/seed/wg-rulis-1/720/1280'),
    ('rulishergx', 'Nuevo beat, nuevo flow', 'linear-gradient(135deg,#C98300,#1a1a1a)', 4, FALSE, 'https://picsum.photos/seed/wg-rulis-2/720/1280'),
    ('rulishergx', 'Nos vemos en el show', 'linear-gradient(135deg,#3a0a0a,#C98300)', 2, FALSE, 'https://picsum.photos/seed/wg-rulis-3/720/1280'),

    ('redkazta', 'Wild Gvng HQ 📍', 'linear-gradient(135deg,#000000,#C98300)', 7, FALSE, 'https://picsum.photos/seed/wg-red-1/720/1280'),
    ('redkazta', 'Se viene algo grande…', 'linear-gradient(135deg,#8A0303,#000000)', 5, FALSE, 'https://picsum.photos/seed/wg-red-2/720/1280'),
    ('redkazta', 'Crew, manténganse activos', 'linear-gradient(135deg,#1a1a1a,#5a2a00)', 3, FALSE, 'https://picsum.photos/seed/wg-red-3/720/1280'),
    ('redkazta', 'Behind the scenes para close friends 👀', 'linear-gradient(135deg,#0066FF,#7DD3FC)', 2, TRUE, 'https://picsum.photos/seed/wg-red-4/720/1280'),

    ('admin', 'Anuncio de la crew', 'linear-gradient(135deg,#000000,#8A0303)', 8, FALSE, 'https://picsum.photos/seed/wg-admin-1/720/1280'),
    ('admin', 'Nuevas fechas pronto 🗓️', 'linear-gradient(135deg,#2b0a0a,#C98300)', 6, FALSE, 'https://picsum.photos/seed/wg-admin-2/720/1280'),
    ('admin', 'Bienvenidos a Wild Gvng', 'linear-gradient(135deg,#1a1a1a,#C98300)', 4, FALSE, 'https://picsum.photos/seed/wg-admin-3/720/1280'),

    ('angel', 'Esperando el próximo drop 👀', 'linear-gradient(135deg,#1a1a1a,#8A0303)', 3, FALSE, 'https://picsum.photos/seed/wg-angel-1/720/1280'),
    ('angel', 'Ya listo para el show', 'linear-gradient(135deg,#C98300,#1a1a1a)', 1, FALSE, 'https://picsum.photos/seed/wg-angel-2/720/1280')
)
INSERT INTO public.stories (user_id, media_url, caption, text_content, background, created_at, expires_at, close_friends_only)
SELECT
  p.id,
  s.imagen,
  s.texto,
  NULL,
  s.fondo,
  NOW() - (s.horas || ' hours')::interval,
  NOW() - (s.horas || ' hours')::interval + INTERVAL '24 hours',
  s.solo_close
FROM seeds s
JOIN public.profiles p ON p.username = s.username;

-- 4) Notas nuevas (vigentes 24 h)
WITH fresh_notes(username, texto) AS (
  VALUES
    ('axelanistrox', 'Nuevo track esta noche 🔥'),
    ('jangelcastanedap', 'En el estudio 🎙️'),
    ('rulishergx', '¿Qué beat les late más?'),
    ('redkazta', 'Wild Gvng HQ 📍'),
    ('admin', 'Anuncios de la crew en el ERP'),
    ('angel', 'Esperando el próximo drop')
)
UPDATE public.profiles p
SET note = n.texto,
    note_updated_at = NOW()
FROM fresh_notes n
WHERE p.username = n.username;

-- 5) Avatares de ejemplo para perfiles sin foto
UPDATE public.profiles p
SET avatar_url = 'https://i.pravatar.cc/200?u=' || p.username
WHERE p.username IN (
  'axelanistrox', 'jangelcastanedap', 'rulishergx',
  'redkazta', 'admin', 'angel'
)
  AND (p.avatar_url IS NULL OR btrim(p.avatar_url) = '');

COMMIT;

-- Verificación: historias activas, close friends y notas vigentes
SELECT
  p.username,
  p.note,
  p.note_updated_at,
  (
    SELECT count(*)
    FROM public.stories s
    WHERE s.user_id = p.id
      AND s.expires_at > NOW()
  ) AS historias_activas,
  (
    SELECT count(*)
    FROM public.stories s
    WHERE s.user_id = p.id
      AND s.expires_at > NOW()
      AND s.close_friends_only
  ) AS historias_close
FROM public.profiles p
WHERE p.username IN (
  'axelanistrox', 'jangelcastanedap', 'rulishergx',
  'redkazta', 'admin', 'angel'
)
ORDER BY p.username;
