-- =====================================================
-- Expiración de historias (24 horas)
-- Requiere 20261129_stories_text.sql
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
-- =====================================================

-- Todas las historias nuevas expiran 24 h después de crearse
ALTER TABLE public.stories
  ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '24 hours');

CREATE OR REPLACE FUNCTION public.set_story_expiration()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.expires_at IS NULL THEN
    NEW.expires_at := COALESCE(NEW.created_at, NOW()) + INTERVAL '24 hours';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS stories_set_expiration ON public.stories;
CREATE TRIGGER stories_set_expiration
  BEFORE INSERT ON public.stories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_story_expiration();

-- Historias existentes sin fecha de expiración
UPDATE public.stories
SET expires_at = COALESCE(created_at, NOW()) + INTERVAL '24 hours'
WHERE expires_at IS NULL;

CREATE INDEX IF NOT EXISTS stories_user_expires_idx
  ON public.stories(user_id, expires_at);

-- Limpieza: borra historias expiradas que no estén guardadas en una destacada
CREATE OR REPLACE FUNCTION public.cleanup_expired_stories()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INTEGER;
BEGIN
  DELETE FROM public.stories s
  WHERE s.expires_at IS NOT NULL
    AND s.expires_at < NOW()
    AND NOT EXISTS (
      SELECT 1
      FROM public.highlight_stories hs
      WHERE hs.story_id = s.id
    );
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cleanup_expired_stories() TO authenticated;

-- Programar limpieza cada hora si pg_cron está disponible
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wg-cleanup-expired-stories') THEN
      PERFORM cron.unschedule('wg-cleanup-expired-stories');
    END IF;
    PERFORM cron.schedule(
      'wg-cleanup-expired-stories',
      '15 * * * *',
      'SELECT public.cleanup_expired_stories();'
    );
  END IF;
END $$;

SELECT
  (SELECT count(*) FROM public.stories WHERE expires_at > NOW()) AS historias_activas,
  (SELECT count(*) FROM public.stories WHERE expires_at <= NOW()) AS historias_expiradas;
