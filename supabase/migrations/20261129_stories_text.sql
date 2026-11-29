-- =====================================================
-- Historias con texto (además de imágenes)
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
-- =====================================================

ALTER TABLE public.stories ALTER COLUMN media_url DROP NOT NULL;
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS text_content TEXT;
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS background TEXT;
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

SELECT
  count(*) FILTER (WHERE media_url IS NOT NULL) AS con_imagen,
  count(*) FILTER (WHERE text_content IS NOT NULL) AS con_texto
FROM public.stories;
