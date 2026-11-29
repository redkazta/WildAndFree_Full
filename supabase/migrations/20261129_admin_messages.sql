-- =====================================================
-- Reglas de perfil admin: no recibe mensajes
-- Requiere 20261128_messages.sql
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
-- =====================================================

CREATE OR REPLACE FUNCTION public.resolve_user_role(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT CASE
        WHEN lower(trim(r.name)) IN (
          'owner', 'admin', 'administrador', 'administrator',
          'ceo', 'ceo wildgvng', 'ceo wild gvng', 'fundador', 'founder'
        ) THEN 'admin'
        WHEN lower(trim(r.name)) LIKE 'staff%'
          OR lower(trim(r.name)) IN ('manager', 'gerente', 'moderator', 'moderador', 'coordinator', 'coordinador') THEN 'staff'
        WHEN lower(trim(r.name)) IN ('artist', 'artista', 'talento', 'talent') THEN 'artist'
        ELSE 'fan'
      END
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = p_user_id
      ORDER BY CASE
        WHEN lower(trim(r.name)) IN (
          'owner', 'admin', 'administrador', 'administrator',
          'ceo', 'ceo wildgvng', 'ceo wild gvng', 'fundador', 'founder'
        ) THEN 5
        WHEN lower(trim(r.name)) LIKE 'staff%'
          OR lower(trim(r.name)) IN ('manager', 'gerente', 'moderator', 'moderador', 'coordinator', 'coordinador') THEN 4
        WHEN lower(trim(r.name)) IN ('artist', 'artista', 'talento', 'talent') THEN 3
        ELSE 2
      END DESC
      LIMIT 1
    ),
    (SELECT lower(p.role) FROM public.profiles p WHERE p.id = p_user_id),
    'fan'
  );
$$;

-- El selector de destinatarios nunca muestra admins
CREATE OR REPLACE FUNCTION public.get_message_candidates()
RETURNS TABLE(
  id UUID,
  nombre TEXT,
  username TEXT,
  avatar_url TEXT,
  role TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH me AS (
    SELECT public.resolve_user_role(auth.uid()) AS role
  )
  SELECT
    p.id,
    p.nombre,
    p.username,
    p.avatar_url,
    public.resolve_user_role(p.id) AS role
  FROM public.profiles p
  CROSS JOIN me
  WHERE auth.uid() IS NOT NULL
    AND p.id <> auth.uid()
    AND p.username IS NOT NULL
    AND public.resolve_user_role(p.id) <> 'admin'
    AND (me.role <> 'fan' OR public.resolve_user_role(p.id) = 'fan')
  ORDER BY p.nombre NULLS LAST, p.username
  LIMIT 200;
$$;

-- No se puede abrir un chat con un admin
CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation(p_target UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me UUID := auth.uid();
  v_my_role TEXT;
  v_target_role TEXT;
  v_id UUID;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para enviar mensajes';
  END IF;
  IF p_target IS NULL OR p_target = v_me THEN
    RAISE EXCEPTION 'Destinatario inválido';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target) THEN
    RAISE EXCEPTION 'Usuario no encontrado';
  END IF;

  v_my_role := public.resolve_user_role(v_me);
  v_target_role := public.resolve_user_role(p_target);

  IF v_target_role = 'admin' THEN
    RAISE EXCEPTION 'Este perfil no recibe mensajes';
  END IF;

  IF v_my_role = 'fan' AND v_target_role <> 'fan' THEN
    RAISE EXCEPTION 'Los fans solo pueden iniciar chats con otros fans';
  END IF;

  SELECT c.id INTO v_id
  FROM public.conversations c
  JOIN public.conversation_members m1
    ON m1.conversation_id = c.id AND m1.user_id = v_me
  JOIN public.conversation_members m2
    ON m2.conversation_id = c.id AND m2.user_id = p_target
  WHERE c.type = 'direct'
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  INSERT INTO public.conversations (type, created_by)
  VALUES ('direct', v_me)
  RETURNING id INTO v_id;

  INSERT INTO public.conversation_members (conversation_id, user_id)
  VALUES (v_id, v_me), (v_id, p_target)
  ON CONFLICT DO NOTHING;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_user_role(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_message_candidates() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(UUID) TO authenticated;

-- Bloquear también el envío a conversaciones que ya incluyan a un admin
CREATE OR REPLACE FUNCTION public.conversation_has_admin(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_members cm
    WHERE cm.conversation_id = p_conversation_id
      AND public.resolve_user_role(cm.user_id) = 'admin'
  );
$$;

GRANT EXECUTE ON FUNCTION public.conversation_has_admin(UUID) TO authenticated;

DROP POLICY IF EXISTS "Members send messages" ON public.messages;
CREATE POLICY "Members send messages" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_conversation_member(conversation_id, auth.uid())
    AND NOT public.conversation_has_admin(conversation_id)
  );
