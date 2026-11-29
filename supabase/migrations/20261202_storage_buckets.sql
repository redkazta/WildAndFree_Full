-- =====================================================
-- Wild Gvng — Buckets de Storage (historias y avatares)
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
--
-- Sin esto, subir fotos de historia o cambiar el avatar falla con
-- "Bucket not found" / "row-level security policy".
-- =====================================================

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('stories', 'stories', TRUE),
  ('avatars', 'avatars', TRUE)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

-- Lectura pública de fotos de historias y avatares
DROP POLICY IF EXISTS "Wild media public read" ON storage.objects;
CREATE POLICY "Wild media public read" ON storage.objects
FOR SELECT TO public
USING (bucket_id IN ('stories', 'avatars'));

-- Subida solo dentro de la carpeta del usuario autenticado
DROP POLICY IF EXISTS "Wild media owner insert" ON storage.objects;
CREATE POLICY "Wild media owner insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id IN ('stories', 'avatars')
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Avatar usa upsert: necesita UPDATE sobre su propio archivo
DROP POLICY IF EXISTS "Wild media owner update" ON storage.objects;
CREATE POLICY "Wild media owner update" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id IN ('stories', 'avatars')
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id IN ('stories', 'avatars')
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Wild media owner delete" ON storage.objects;
CREATE POLICY "Wild media owner delete" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id IN ('stories', 'avatars')
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Verificación
SELECT id, name, public
FROM storage.buckets
WHERE id IN ('stories', 'avatars');
