-- =====================================================
-- Wild Gvng — Seed de historias y notas renovadas
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
--
-- Qué hace:
--   1. Borra TODAS las historias anteriores.
--   2. Limpia TODAS las notas anteriores.
--   3. Crea 3 historias vigentes por artista/crew (expiran en 24 h).
--   4. Crea una nota nueva para cada perfil sembrado.
--
-- Es seguro correrlo varias veces: siempre deja el feed limpio.
-- Requiere 20261212_note_expiry.sql para note_updated_at.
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

-- 3) Historias nuevas (3 por usuario)
WITH seeds(username, texto, fondo, horas) AS (
  VALUES
    ('axelanistrox', 'Sesión nueva en el estudio 🎙️', 'linear-gradient(135deg,#C98300,#8A0303)', 4),
    ('axelanistrox', '¿Qué track quieren que suelte primero?', 'linear-gradient(135deg,#1a1a1a,#C98300)', 2),
    ('axelanistrox', 'Torreón de noche 🔥', 'linear-gradient(135deg,#8A0303,#1a1a1a)', 1),

    ('jangelcastanedap', 'En el booth con la crew', 'linear-gradient(135deg,#2b0a0a,#C98300)', 5),
    ('jangelcastanedap', 'Próximo drop en camino…', 'linear-gradient(135deg,#000000,#8A0303)', 3),
    ('jangelcastanedap', 'Gracias por el apoyo 🖤', 'linear-gradient(135deg,#1a1a1a,#3a3a3a)', 1),

    ('rulishergx', 'Ensayo general 🥊', 'linear-gradient(135deg,#8A0303,#000000)', 6),
    ('rulishergx', 'Nuevo beat, nuevo flow', 'linear-gradient(135deg,#C98300,#1a1a1a)', 4),
    ('rulishergx', 'Nos vemos en el show', 'linear-gradient(135deg,#3a0a0a,#C98300)', 2),

    ('redkazta', 'Wild Gvng HQ 📍', 'linear-gradient(135deg,#000000,#C98300)', 7),
    ('redkazta', 'Se viene algo grande…', 'linear-gradient(135deg,#8A0303,#000000)', 5),
    ('redkazta', 'Crew, manténganse activos', 'linear-gradient(135deg,#1a1a1a,#5a2a00)', 3),

    ('admin', 'Anuncio de la crew', 'linear-gradient(135deg,#000000,#8A0303)', 8),
    ('admin', 'Nuevas fechas pronto 🗓️', 'linear-gradient(135deg,#2b0a0a,#C98300)', 6),
    ('admin', 'Bienvenidos a Wild Gvng', 'linear-gradient(135deg,#1a1a1a,#C98300)', 4),

    ('angel', 'Esperando el próximo drop 👀', 'linear-gradient(135deg,#1a1a1a,#8A0303)', 3),
    ('angel', 'Ya listo para el show', 'linear-gradient(135deg,#C98300,#1a1a1a)', 1)
)
INSERT INTO public.stories (user_id, text_content, background, created_at, expires_at)
SELECT
  p.id,
  s.texto,
  s.fondo,
  NOW() - (s.horas || ' hours')::interval,
  NOW() - (s.horas || ' hours')::interval + INTERVAL '24 hours'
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

COMMIT;

-- Verificación: historias activas y notas vigentes
SELECT
  p.username,
  p.note,
  p.note_updated_at,
  (
    SELECT count(*)
    FROM public.stories s
    WHERE s.user_id = p.id
      AND s.expires_at > NOW()
  ) AS historias_activas
FROM public.profiles p
WHERE p.username IN (
  'axelanistrox', 'jangelcastanedap', 'rulishergx',
  'redkazta', 'admin', 'angel'
)
ORDER BY p.username;
