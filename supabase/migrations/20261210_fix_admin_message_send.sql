-- =====================================================
-- Wild Gvng — Fix envío de mensajes con admins
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
--
-- Problema: la policy "Members send messages" bloqueaba cualquier
-- mensaje en una conversación que incluyera a un admin, incluso
-- cuando el admin era el remitente (403).
--
-- Regla nueva:
--   · fan  -> conversación con admin: bloqueado
--   · admin/staff/artist -> puede escribir en cualquier conversación
--   · nadie puede abrir un chat nuevo con un admin
-- =====================================================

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

REVOKE ALL ON FUNCTION public.conversation_has_admin(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.conversation_has_admin(UUID) TO authenticated;

DROP POLICY IF EXISTS "Members send messages" ON public.messages;
CREATE POLICY "Members send messages" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_conversation_member(conversation_id, auth.uid())
    AND (
      public.resolve_user_role(auth.uid()) <> 'fan'
      OR NOT public.conversation_has_admin(conversation_id)
    )
  );

-- Reabrir conversaciones sin permitir fans -> admin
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
  v_status TEXT;
  v_needs_request BOOLEAN;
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

  v_needs_request := (v_my_role = 'fan' AND v_target_role <> 'fan');

  SELECT c.id, c.request_status INTO v_id, v_status
  FROM public.conversations c
  JOIN public.conversation_members m1
    ON m1.conversation_id = c.id AND m1.user_id = v_me
  JOIN public.conversation_members m2
    ON m2.conversation_id = c.id AND m2.user_id = p_target
  WHERE c.type = 'direct'
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    IF v_status = 'denied' THEN
      UPDATE public.conversations
      SET request_status = CASE WHEN v_needs_request THEN 'pending' ELSE 'approved' END,
          requested_by = CASE WHEN v_needs_request THEN v_me ELSE NULL END,
          approved_at = NULL,
          approved_by = NULL,
          updated_at = NOW()
      WHERE id = v_id;
    END IF;
    RETURN v_id;
  END IF;

  INSERT INTO public.conversations (type, created_by, request_status, requested_by)
  VALUES (
    'direct',
    v_me,
    CASE WHEN v_needs_request THEN 'pending' ELSE 'approved' END,
    CASE WHEN v_needs_request THEN v_me ELSE NULL END
  )
  RETURNING id INTO v_id;

  INSERT INTO public.conversation_members (conversation_id, user_id)
  VALUES (v_id, v_me), (v_id, p_target)
  ON CONFLICT DO NOTHING;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_direct_conversation(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(UUID) TO authenticated;

-- Verificación
SELECT
  public.resolve_user_role(auth.uid()) AS mi_rol,
  public.conversation_has_admin(id) AS tiene_admin
FROM public.conversations
LIMIT 1;
