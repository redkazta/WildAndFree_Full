-- =====================================================
-- Wild Gvng — Tienda de emojis y stickers con Wild Tokens
-- Ejecutar en el SQL Editor de Supabase (hepsyuwaymwlvyaddecs).
-- Idempotente.
--
-- Reglas:
--   · El catálogo es público (solo lectura).
--   · Cada usuario compra ítems con WT.
--   · La compra descuenta tokens de forma atómica.
-- =====================================================

-- 1) Catálogo
CREATE TABLE IF NOT EXISTS public.sticker_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('emoji', 'sticker')),
  value TEXT NOT NULL,
  label TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2) Compras por usuario
CREATE TABLE IF NOT EXISTS public.user_sticker_items (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.sticker_items(id) ON DELETE CASCADE,
  purchased_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, item_id)
);

CREATE INDEX IF NOT EXISTS user_sticker_items_user_idx
  ON public.user_sticker_items(user_id);

-- 3) RLS
ALTER TABLE public.sticker_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sticker_items ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.sticker_items TO anon, authenticated;
GRANT SELECT ON public.user_sticker_items TO authenticated;

DROP POLICY IF EXISTS "Sticker catalog is public" ON public.sticker_items;
CREATE POLICY "Sticker catalog is public" ON public.sticker_items
  FOR SELECT TO public
  USING (active);

DROP POLICY IF EXISTS "Users see own sticker items" ON public.user_sticker_items;
CREATE POLICY "Users see own sticker items" ON public.user_sticker_items
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- 4) Compra atómica
CREATE OR REPLACE FUNCTION public.purchase_sticker_item(p_item_id TEXT)
RETURNS TABLE(item_id TEXT, balance INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_price INTEGER;
  v_balance INTEGER;
  v_label TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para comprar';
  END IF;

  SELECT si.price, si.label
  INTO v_price, v_label
  FROM public.sticker_items si
  WHERE si.id = p_item_id AND si.active;

  IF v_price IS NULL THEN
    RAISE EXCEPTION 'Artículo no disponible';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_sticker_items usi
    WHERE usi.user_id = v_uid AND usi.item_id = p_item_id
  ) THEN
    SELECT ut.balance INTO v_balance
    FROM public.user_tokens ut WHERE ut.user_id = v_uid;
    RETURN QUERY SELECT p_item_id, COALESCE(v_balance, 0);
    RETURN;
  END IF;

  INSERT INTO public.user_tokens (user_id, balance)
  VALUES (v_uid, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT ut.balance INTO v_balance
  FROM public.user_tokens ut
  WHERE ut.user_id = v_uid
  FOR UPDATE;

  IF v_balance < v_price THEN
    RAISE EXCEPTION 'No tienes suficientes Wild Tokens (te faltan %)', v_price - v_balance;
  END IF;

  UPDATE public.user_tokens ut
  SET balance = ut.balance - v_price,
      updated_at = NOW()
  WHERE ut.user_id = v_uid
  RETURNING ut.balance INTO v_balance;

  INSERT INTO public.user_sticker_items (user_id, item_id)
  VALUES (v_uid, p_item_id)
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT p_item_id, v_balance;
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_sticker_item(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_sticker_item(TEXT) TO authenticated;

-- 5) Catálogo inicial (precios accesibles para probar)
INSERT INTO public.sticker_items (id, kind, value, label, price, sort_order, active) VALUES
  ('emoji-fire',        'emoji',   '🔥', 'Fuego',          50, 10, TRUE),
  ('emoji-black-heart', 'emoji',   '🖤', 'Corazón negro',  60, 20, TRUE),
  ('emoji-rock',        'emoji',   '🤘', 'Rock',           60, 30, TRUE),
  ('emoji-bolt',        'emoji',   '⚡', 'Rayo',           50, 40, TRUE),
  ('emoji-hundred',     'emoji',   '💯', 'Cien',           50, 50, TRUE),
  ('emoji-wolf',        'emoji',   '🐺', 'Lobo',          100, 60, TRUE),
  ('emoji-diamond',     'emoji',   '💎', 'Diamante',      120, 70, TRUE),
  ('emoji-crown',       'emoji',   '👑', 'Corona',        150, 80, TRUE),

  ('sticker-skull',     'sticker', '💀', 'Calavera',       80, 10, TRUE),
  ('sticker-clown',     'sticker', '🤡', 'Payaso',         80, 20, TRUE),
  ('sticker-lips',      'sticker', '💋', 'Besos',         100, 30, TRUE),
  ('sticker-bottle',    'sticker', '🍾', 'Botella',       100, 40, TRUE),
  ('sticker-alien',     'sticker', '👽', 'Alien',         120, 50, TRUE),
  ('sticker-brain',     'sticker', '🧠', 'Cerebro',       120, 60, TRUE),
  ('sticker-rocket',    'sticker', '🚀', 'Cohete',        150, 70, TRUE),
  ('sticker-middle',    'sticker', '🖕', 'Dedo',          200, 80, TRUE)
ON CONFLICT (id) DO UPDATE SET
  kind = EXCLUDED.kind,
  value = EXCLUDED.value,
  label = EXCLUDED.label,
  price = EXCLUDED.price,
  sort_order = EXCLUDED.sort_order,
  active = EXCLUDED.active;

-- 6) Verificación
SELECT
  (SELECT count(*) FROM public.sticker_items WHERE active) AS items_activos,
  (SELECT count(*) FROM public.sticker_items WHERE kind = 'emoji') AS emojis,
  (SELECT count(*) FROM public.sticker_items WHERE kind = 'sticker') AS stickers,
  (SELECT count(*) FROM public.user_sticker_items) AS compras;
