-- =====================================================
-- Wild Gvng — Metadatos de mensajes (respuestas a historias)
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
-- =====================================================

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- Verificación
SELECT count(*) AS mensajes_con_metadata
FROM public.messages
WHERE metadata IS NOT NULL AND metadata <> '{}'::jsonb;
