-- =====================================================
-- Wild Gvng — Solicitudes de mensaje
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
--
-- Regla:
--   fan -> artista/staff/admin  => la conversación nace "pending"
--   artista/staff/admin -> quien sea => "approved"
--   fan -> fan => "approved"
--
-- El destinatario (no fan) ve la carpeta "Solicitudes de mensajes".
-- Al aprobar, el chat pasa a la bandeja normal.
-- =====================================================

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS request_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'conversations_request_status_check'
  ) THEN
    ALTER TABLE public.conversations
      ADD CONSTRAINT conversations_request_status_check
      CHECK (request_status IN ('pending', 'approved', 'denied'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS conversations_request_status_idx
  ON public.conversations(request_status);

-- ── Candidatos para iniciar chat ──
-- Los fans ahora sí pueden escribir a artistas/staff (va como solicitud).
-- Los admins quedan fuera de la búsqueda.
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
  SELECT
    p.id,
    p.nombre,
    p.username,
    p.avatar_url,
    public.resolve_user_role(p.id) AS role
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND p.id <> auth.uid()
    AND p.username IS NOT NULL
    AND COALESCE(public.resolve_user_role(p.id), 'fan') <> 'admin'
  ORDER BY p.nombre NULLS LAST, p.username
  LIMIT 200;
$$;

-- ── Abrir/recuperar chat directo ──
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
    -- Si estaba rechazada, un nuevo intento la vuelve a poner en revisión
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

-- ── Aprobar/denegar solicitud ──
CREATE OR REPLACE FUNCTION public.respond_message_request(
  p_conversation_id UUID,
  p_approve BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me UUID := auth.uid();
  v_conv public.conversations%ROWTYPE;
  v_my_role TEXT;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  SELECT * INTO v_conv
  FROM public.conversations
  WHERE id = p_conversation_id AND type = 'direct'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitud no encontrada';
  END IF;
  IF v_conv.request_status <> 'pending' THEN
    RAISE EXCEPTION 'La solicitud ya fue respondida';
  END IF;
  IF v_conv.requested_by = v_me THEN
    RAISE EXCEPTION 'No puedes responder tu propia solicitud';
  END IF;
  IF NOT public.is_conversation_member(p_conversation_id, v_me) THEN
    RAISE EXCEPTION 'No perteneces a esta conversación';
  END IF;

  v_my_role := public.resolve_user_role(v_me);
  IF v_my_role = 'fan' THEN
    RAISE EXCEPTION 'Solo artistas, staff o admins pueden aprobar solicitudes';
  END IF;

  UPDATE public.conversations
  SET request_status = CASE WHEN p_approve THEN 'approved' ELSE 'denied' END,
      approved_at = CASE WHEN p_approve THEN NOW() ELSE NULL END,
      approved_by = v_me,
      updated_at = NOW()
  WHERE id = p_conversation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_message_candidates() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_or_create_direct_conversation(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.respond_message_request(UUID, BOOLEAN) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_message_candidates() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_message_request(UUID, BOOLEAN) TO authenticated;

-- Verificación
SELECT request_status, count(*)
FROM public.conversations
WHERE type = 'direct'
GROUP BY request_status;
