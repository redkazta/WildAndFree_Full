-- =====================================================
-- Wild Gvng — Seed de Wild Tokens + solicitudes de mensaje
-- Ejecutar DESPUÉS de:
--   · 20261207_wild_tokens.sql
--   · 20261207_message_requests.sql
--
-- Da saldo WT de prueba y crea 2 solicitudes pendientes:
--   angel                 -> axelanistrox
--   jangelcastanedaperez  -> rulishergx
-- =====================================================

-- 1) Saldo WT de prueba
INSERT INTO public.user_tokens (user_id, balance)
SELECT
  p.id,
  CASE
    WHEN lower(COALESCE(p.role, '')) = 'admin' THEN 500
    WHEN lower(COALESCE(p.role, '')) = 'artist' THEN 250
    ELSE 100
  END
FROM public.profiles p
WHERE p.username IS NOT NULL
ON CONFLICT (user_id) DO UPDATE
  SET balance = GREATEST(user_tokens.balance, EXCLUDED.balance),
      updated_at = NOW();

-- 2) Solicitudes pendientes de ejemplo
DO $$
DECLARE
  v_fan UUID;
  v_artist UUID;
  v_conv UUID;
  v_msg UUID;
BEGIN
  -- angel -> axelanistrox
  SELECT id INTO v_fan FROM public.profiles WHERE username = 'angel';
  SELECT id INTO v_artist FROM public.profiles WHERE username = 'axelanistrox';
  IF v_fan IS NOT NULL AND v_artist IS NOT NULL THEN
    SELECT c.id INTO v_conv
    FROM public.conversations c
    JOIN public.conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = v_fan
    JOIN public.conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = v_artist
    WHERE c.type = 'direct'
    LIMIT 1;

    IF v_conv IS NULL THEN
      v_conv := md5('wg-request:angel:axelanistrox')::uuid;
      INSERT INTO public.conversations (id, type, created_by, request_status, requested_by)
      VALUES (v_conv, 'direct', v_fan, 'pending', v_fan)
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.conversation_members (conversation_id, user_id)
      VALUES (v_conv, v_fan), (v_conv, v_artist)
      ON CONFLICT DO NOTHING;

      INSERT INTO public.messages (id, conversation_id, sender_id, content)
      VALUES (
        md5('wg-request-msg:angel:axelanistrox')::uuid,
        v_conv,
        v_fan,
        'Hola, vi tu nota. ¿Sigue abierta la convocatoria para el freestyle?'
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END IF;

  -- jangelcastanedaperez -> rulishergx
  SELECT id INTO v_fan FROM public.profiles WHERE username = 'jangelcastanedaperez';
  SELECT id INTO v_artist FROM public.profiles WHERE username = 'rulishergx';
  IF v_fan IS NOT NULL AND v_artist IS NOT NULL THEN
    SELECT c.id INTO v_conv
    FROM public.conversations c
    JOIN public.conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = v_fan
    JOIN public.conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = v_artist
    WHERE c.type = 'direct'
    LIMIT 1;

    IF v_conv IS NULL THEN
      v_conv := md5('wg-request:jangelcastanedaperez:rulishergx')::uuid;
      INSERT INTO public.conversations (id, type, created_by, request_status, requested_by)
      VALUES (v_conv, 'direct', v_fan, 'pending', v_fan)
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.conversation_members (conversation_id, user_id)
      VALUES (v_conv, v_fan), (v_conv, v_artist)
      ON CONFLICT DO NOTHING;

      INSERT INTO public.messages (id, conversation_id, sender_id, content)
      VALUES (
        md5('wg-request-msg:jangelcastanedaperez:rulishergx')::uuid,
        v_conv,
        v_fan,
        '¿Todavía tienes lugares para el taller de escritura?'
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END IF;
END $$;

-- Verificación
SELECT p.username, COALESCE(t.balance, 0) AS wt
FROM public.profiles p
LEFT JOIN public.user_tokens t ON t.user_id = p.id
WHERE p.username IS NOT NULL
ORDER BY p.username;

SELECT count(*) FILTER (WHERE request_status = 'pending') AS solicitudes_pendientes
FROM public.conversations;
