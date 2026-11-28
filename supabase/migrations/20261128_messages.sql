-- =====================================================
-- Mensajería directa + nota de perfil
-- Ejecutar en el SQL Editor de Supabase.
-- Idempotente.
--
-- Reglas de roles:
--   - fan -> solo puede iniciar chats con otros fans
--   - artist / staff / admin -> pueden iniciar chats con cualquiera
--   - un fan SÍ puede responder en un chat que ya le abrieron
--   - invitados (sin sesión) no pueden enviar mensajes
-- =====================================================

-- ── Nota de perfil (burbuja "Nota..." sobre el avatar) ──
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS note TEXT;

-- ── Tablas ──
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  type TEXT DEFAULT 'direct' CHECK (type IN ('direct', 'group')),
  name TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.conversation_members (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  UNIQUE (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT,
  image_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  CHECK (content IS NOT NULL OR image_url IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS conversation_members_user_idx ON public.conversation_members(user_id);
CREATE INDEX IF NOT EXISTS conversation_members_conversation_idx ON public.conversation_members(conversation_id);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON public.messages(conversation_id, created_at DESC);

-- ── Helpers ──

-- Rol real del usuario (admin > staff > artist > fan), con fallback a profiles.role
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
        WHEN lower(r.name) IN ('owner', 'admin') THEN 'admin'
        WHEN lower(r.name) LIKE 'staff%' THEN 'staff'
        WHEN lower(r.name) = 'artist' THEN 'artist'
        WHEN lower(r.name) = 'fan' THEN 'fan'
        ELSE lower(r.name)
      END
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = p_user_id
      ORDER BY CASE
        WHEN lower(r.name) IN ('owner', 'admin') THEN 5
        WHEN lower(r.name) LIKE 'staff%' THEN 4
        WHEN lower(r.name) = 'artist' THEN 3
        WHEN lower(r.name) = 'fan' THEN 2
        ELSE 1
      END DESC
      LIMIT 1
    ),
    (SELECT lower(p.role) FROM public.profiles p WHERE p.id = p_user_id),
    'fan'
  );
$$;

-- Evita recursión de RLS al consultar miembros
CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conversation_id UUID, p_user_id UUID)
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
      AND cm.user_id = p_user_id
      AND cm.left_at IS NULL
  );
$$;

-- Personas a las que el usuario actual puede escribir (respetando la regla de fan)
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
    AND (me.role <> 'fan' OR public.resolve_user_role(p.id) = 'fan')
  ORDER BY p.nombre NULLS LAST, p.username
  LIMIT 200;
$$;

-- Abre (o recupera) el chat directo con otro usuario.
-- La regla de roles se valida aquí, en el servidor.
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

REVOKE ALL ON FUNCTION public.resolve_user_role(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_conversation_member(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_message_candidates() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_or_create_direct_conversation(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_user_role(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_conversation_member(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_message_candidates() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(UUID) TO authenticated;

-- ── RLS ──
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.conversations TO authenticated;
GRANT SELECT, INSERT ON public.conversation_members TO authenticated;
GRANT SELECT, INSERT ON public.messages TO authenticated;

DROP POLICY IF EXISTS "Conversations readable by members" ON public.conversations;
CREATE POLICY "Conversations readable by members" ON public.conversations
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(id, auth.uid()) OR created_by = auth.uid());

DROP POLICY IF EXISTS "Users create own conversations" ON public.conversations;
CREATE POLICY "Users create own conversations" ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Members readable by members" ON public.conversation_members;
CREATE POLICY "Members readable by members" ON public.conversation_members
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

DROP POLICY IF EXISTS "Users join as themselves" ON public.conversation_members;
CREATE POLICY "Users join as themselves" ON public.conversation_members
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Messages readable by members" ON public.messages;
CREATE POLICY "Messages readable by members" ON public.messages
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

DROP POLICY IF EXISTS "Members send messages" ON public.messages;
CREATE POLICY "Members send messages" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_conversation_member(conversation_id, auth.uid())
  );

-- ── updated_at de la conversación al recibir mensaje ──
CREATE OR REPLACE FUNCTION public.touch_conversation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.conversations
  SET updated_at = NOW()
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS messages_touch_conversation ON public.messages;
CREATE TRIGGER messages_touch_conversation
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_conversation();

-- ── Realtime (si la publicación existe) ──
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'messages'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
END $$;

-- ── Seed: una conversación de ejemplo (solo si no hay mensajes) ──
DO $$
DECLARE
  v_sender UUID;
  v_fan UUID;
  v_conv UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.messages) THEN
    RETURN;
  END IF;

  SELECT p.id INTO v_sender
  FROM public.profiles p
  WHERE public.resolve_user_role(p.id) <> 'fan'
    AND p.username IS NOT NULL
  ORDER BY CASE WHEN p.username = 'redkazta' THEN 0 ELSE 1 END, p.created_at
  LIMIT 1;

  SELECT p.id INTO v_fan
  FROM public.profiles p
  WHERE public.resolve_user_role(p.id) = 'fan'
    AND p.username IS NOT NULL
    AND p.id <> COALESCE(v_sender, '00000000-0000-0000-0000-000000000000'::uuid)
  ORDER BY p.created_at
  LIMIT 1;

  IF v_sender IS NULL OR v_fan IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.conversations (type, created_by)
  VALUES ('direct', v_sender)
  RETURNING id INTO v_conv;

  INSERT INTO public.conversation_members (conversation_id, user_id)
  VALUES (v_conv, v_sender), (v_conv, v_fan)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.messages (conversation_id, sender_id, content, created_at) VALUES
    (v_conv, v_sender, 'Bienvenido a la crew. Aquí puedes escribirme directo.', NOW() - INTERVAL '2 hours'),
    (v_conv, v_fan, 'Gracias, ya ando listo para lo que sigue.', NOW() - INTERVAL '90 minutes'),
    (v_conv, v_sender, 'Perfecto. Mantente atento a las noticias.', NOW() - INTERVAL '1 hour');
END $$;

-- ── Notas de ejemplo sobre el avatar (solo si están vacías) ──
UPDATE public.profiles p
SET note = v.note
FROM (
  SELECT id,
         CASE (row_number() OVER (ORDER BY created_at)) % 5
           WHEN 0 THEN 'En el estudio 🎙️'
           WHEN 1 THEN 'Próximo show 🔥'
           WHEN 2 THEN 'Nuevo drop pronto'
           WHEN 3 THEN 'Torreón representa'
           ELSE 'Siempre Wild 🤘'
         END AS note
  FROM public.profiles
  WHERE note IS NULL
) v
WHERE p.id = v.id;

-- Verificación
SELECT
  (SELECT count(*) FROM public.conversations) AS conversaciones,
  (SELECT count(*) FROM public.messages) AS mensajes,
  (SELECT count(*) FROM public.profiles WHERE note IS NOT NULL) AS notas;
