-- =====================================================
-- Wild Gvng — Columnas faltantes para el dashboard/ERP
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
--
-- La base viva no tenía estas columnas que el ERP espera:
--   · profiles.is_verified_artist
--   · profiles.verification_status
--   · events.is_active
-- =====================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_verified_artist BOOLEAN DEFAULT FALSE;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS verification_status TEXT DEFAULT 'none';
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS profiles_verification_status_idx
  ON public.profiles(verification_status);
CREATE INDEX IF NOT EXISTS profiles_is_verified_artist_idx
  ON public.profiles(is_verified_artist);

-- Verificación
SELECT
  count(*) FILTER (WHERE COALESCE(is_verified_artist, false)) AS artistas_verificados,
  count(*) FILTER (WHERE verification_status = 'pending') AS verificaciones_pendientes
FROM public.profiles;
