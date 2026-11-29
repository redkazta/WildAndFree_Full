-- =====================================================
-- Wild Gvng — Wild Tokens (WT)
-- Ejecutar en el SQL Editor de Supabase (proyecto hepsyuwaymwlvyaddecs).
--
-- - Asegura una fila de saldo para cada perfil.
-- - Elimina el update libre de user_tokens (hueco de seguridad).
-- - Compras de contenido exclusivo atómicas vía RPC.
-- - Otorgar tokens solo para staff/admin.
-- =====================================================

-- 1) Una fila por perfil
INSERT INTO public.user_tokens (user_id, balance)
SELECT p.id, 0
FROM public.profiles p
ON CONFLICT (user_id) DO NOTHING;

-- 2) Cerrar el update directo de saldo: todo pasa por RPC
DROP POLICY IF EXISTS "System can update token balance" ON public.user_tokens;
DROP POLICY IF EXISTS "Users can update own token balance" ON public.user_tokens;
DROP POLICY IF EXISTS "Users update own tokens" ON public.user_tokens;

-- 3) Retirar funciones viejas e inseguras
DROP FUNCTION IF EXISTS public.decrement_tokens(UUID, INTEGER);
DROP FUNCTION IF EXISTS public.get_token_balance(UUID);

-- 4) Saldo del usuario actual
CREATE OR REPLACE FUNCTION public.get_my_token_balance()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT balance FROM public.user_tokens WHERE user_id = auth.uid()),
    0
  );
$$;

-- 5) Comprar/desbloquear contenido exclusivo (atómico)
CREATE OR REPLACE FUNCTION public.purchase_exclusive_content(p_content_id UUID)
RETURNS TABLE(file_url TEXT, new_balance INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me UUID := auth.uid();
  v_item public.exclusive_content%ROWTYPE;
  v_balance INTEGER;
  v_price INTEGER;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para desbloquear contenido';
  END IF;
  IF p_content_id IS NULL THEN
    RAISE EXCEPTION 'Contenido inválido';
  END IF;

  -- Bloquea el item para que dos compras simultáneas no se dupliquen
  SELECT * INTO v_item
  FROM public.exclusive_content
  WHERE id = p_content_id AND status = 'published'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contenido no disponible';
  END IF;

  v_price := GREATEST(COALESCE(v_item.token_price, 0), 0);

  -- El dueño siempre puede ver su contenido
  IF v_item.user_id = v_me THEN
    RETURN QUERY SELECT v_item.file_url, public.get_my_token_balance();
    RETURN;
  END IF;

  -- Ya comprado: devolver el archivo sin cobrar de nuevo
  IF EXISTS (
    SELECT 1 FROM public.content_purchases
    WHERE user_id = v_me AND content_id = p_content_id
  ) THEN
    RETURN QUERY SELECT v_item.file_url, public.get_my_token_balance();
    RETURN;
  END IF;

  SELECT balance INTO v_balance
  FROM public.user_tokens
  WHERE user_id = v_me
  FOR UPDATE;

  IF v_balance IS NULL THEN
    INSERT INTO public.user_tokens (user_id, balance)
    VALUES (v_me, 0)
    ON CONFLICT (user_id) DO NOTHING;
    v_balance := 0;
  END IF;

  IF v_balance < v_price THEN
    RAISE EXCEPTION 'Saldo insuficiente: necesitas % WT y tienes %', v_price, v_balance;
  END IF;

  UPDATE public.user_tokens
  SET balance = balance - v_price,
      updated_at = NOW()
  WHERE user_id = v_me;

  INSERT INTO public.token_transactions (
    user_id, type, amount, reference, reference_id, description
  )
  VALUES (
    v_me, 'spend', -v_price, 'exclusive_content', p_content_id,
    'Desbloqueo: ' || v_item.title
  );

  INSERT INTO public.content_purchases (
    user_id, content_id, payment_type, tokens_spent
  )
  VALUES (v_me, p_content_id, 'token', v_price)
  ON CONFLICT (user_id, content_id) DO NOTHING;

  RETURN QUERY SELECT v_item.file_url, v_balance - v_price;
END;
$$;

-- 6) Otorgar tokens (staff/admin)
CREATE OR REPLACE FUNCTION public.grant_tokens(
  p_user_id UUID,
  p_amount INTEGER,
  p_description TEXT DEFAULT 'Ajuste manual de Wild Tokens'
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance INTEGER;
BEGIN
  IF NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'Solo staff o admin pueden otorgar Wild Tokens';
  END IF;
  IF p_user_id IS NULL OR p_amount = 0 THEN
    RAISE EXCEPTION 'Datos de tokens inválidos';
  END IF;

  INSERT INTO public.user_tokens (user_id, balance)
  VALUES (p_user_id, p_amount)
  ON CONFLICT (user_id) DO UPDATE
    SET balance = user_tokens.balance + p_amount,
        updated_at = NOW()
  RETURNING balance INTO v_balance;

  INSERT INTO public.token_transactions (
    user_id, type, amount, reference, description
  )
  VALUES (
    p_user_id,
    CASE WHEN p_amount > 0 THEN 'earn' ELSE 'spend' END,
    p_amount,
    'manual_grant',
    p_description
  );

  RETURN v_balance;
END;
$$;

-- 7) Permisos
REVOKE ALL ON FUNCTION public.get_my_token_balance() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purchase_exclusive_content(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.grant_tokens(UUID, INTEGER, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_my_token_balance() TO authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_exclusive_content(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.grant_tokens(UUID, INTEGER, TEXT) TO authenticated;

-- Verificación
SELECT p.username, COALESCE(t.balance, 0) AS wt
FROM public.profiles p
LEFT JOIN public.user_tokens t ON t.user_id = p.id
WHERE p.username IS NOT NULL
ORDER BY p.username;
