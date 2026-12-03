-- =====================================================
-- Wild Gvng — Notas de perfil con caducidad de 24 h
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
-- Idempotente.
--
-- Regla:
--   · La nota vive sobre el avatar del perfil.
--   · Caduca 24 h después de la última edición.
--   · El chat y el perfil solo muestran notas vigentes.
-- =====================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS note_updated_at TIMESTAMPTZ;

-- Notas existentes: se toman como recién editadas para no romper nada.
UPDATE public.profiles
SET note_updated_at = NOW()
WHERE note IS NOT NULL
  AND btrim(note) <> ''
  AND note_updated_at IS NULL;

-- Cada vez que cambia la nota se renueva su fecha de vigencia.
CREATE OR REPLACE FUNCTION public.touch_profile_note()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.note IS DISTINCT FROM OLD.note THEN
    NEW.note_updated_at :=
      CASE
        WHEN NEW.note IS NULL OR btrim(NEW.note) = '' THEN NULL
        ELSE NOW()
      END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_touch_note ON public.profiles;
CREATE TRIGGER profiles_touch_note
  BEFORE UPDATE OF note ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_profile_note();

CREATE INDEX IF NOT EXISTS profiles_note_updated_idx
  ON public.profiles(note_updated_at)
  WHERE note IS NOT NULL;

-- Lectura pública: solo devuelve la nota si sigue vigente.
CREATE OR REPLACE FUNCTION public.get_active_profile_note(p_user_id UUID)
RETURNS TABLE(note TEXT, note_updated_at TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.note, p.note_updated_at
  FROM public.profiles p
  WHERE p.id = p_user_id
    AND p.note IS NOT NULL
    AND btrim(p.note) <> ''
    AND p.note_updated_at IS NOT NULL
    AND p.note_updated_at > NOW() - INTERVAL '24 hours';
$$;

GRANT EXECUTE ON FUNCTION public.get_active_profile_note(UUID) TO anon, authenticated;

-- Limpieza de notas caducadas.
CREATE OR REPLACE FUNCTION public.cleanup_expired_notes()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cleared INTEGER;
BEGIN
  UPDATE public.profiles
  SET note = NULL,
      note_updated_at = NULL
  WHERE note IS NOT NULL
    AND note_updated_at IS NOT NULL
    AND note_updated_at <= NOW() - INTERVAL '24 hours';
  GET DIAGNOSTICS v_cleared = ROW_COUNT;
  RETURN v_cleared;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cleanup_expired_notes() TO authenticated;

-- Programar limpieza cada hora si pg_cron está disponible.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wg-cleanup-expired-notes') THEN
      PERFORM cron.unschedule('wg-cleanup-expired-notes');
    END IF;
    PERFORM cron.schedule(
      'wg-cleanup-expired-notes',
      '25 * * * *',
      'SELECT public.cleanup_expired_notes();'
    );
  END IF;
END $$;

SELECT
  (SELECT count(*) FROM public.profiles WHERE note IS NOT NULL AND note_updated_at > NOW() - INTERVAL '24 hours') AS notas_vigentes,
  (SELECT count(*) FROM public.profiles WHERE note IS NOT NULL AND note_updated_at <= NOW() - INTERVAL '24 hours') AS notas_caducadas;
