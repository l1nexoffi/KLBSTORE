-- =====================================================================
-- KLB STORE · Автовыдача ключей
-- Продавец включает тумблер у товара и вставляет ключи списком (по одному в строке).
-- Каждая покупка получает следующие по порядку ключи: 1-я покупка = ключ 1, 2-я = ключ 2 и т.д.
-- Один ключ никогда не выдаётся дважды. Можно запускать повторно.
-- =====================================================================

ALTER TABLE public.seller_listings ADD COLUMN IF NOT EXISTS auto_delivery boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.klb_listing_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.seller_listings(id) ON DELETE CASCADE,
  seq integer NOT NULL,
  key_text text NOT NULL CHECK (length(key_text) BETWEEN 1 AND 1000),
  status text NOT NULL DEFAULT 'free' CHECK (status IN ('free','sold')),
  order_id uuid,
  sold_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, seq)
);
CREATE INDEX IF NOT EXISTS klb_listing_keys_free_idx ON public.klb_listing_keys(listing_id, seq) WHERE status = 'free';
CREATE INDEX IF NOT EXISTS klb_listing_keys_order_idx ON public.klb_listing_keys(order_id);
ALTER TABLE public.klb_listing_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_listing_keys FROM anon, authenticated;

-- Продавец: текущие ключи и состояние тумблера
CREATE OR REPLACE FUNCTION public.klb_listing_keys_get(p_listing_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_uid uuid := auth.uid(); l public.seller_listings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO l FROM public.seller_listings WHERE id = p_listing_id;
  IF NOT FOUND OR l.seller_id <> v_uid THEN RAISE EXCEPTION 'Listing unavailable'; END IF;
  RETURN jsonb_build_object(
    'auto_delivery', l.auto_delivery,
    'free', (SELECT count(*) FROM public.klb_listing_keys WHERE listing_id = p_listing_id AND status='free'),
    'sold', (SELECT count(*) FROM public.klb_listing_keys WHERE listing_id = p_listing_id AND status='sold'),
    'keys', coalesce((SELECT jsonb_agg(key_text ORDER BY seq) FROM public.klb_listing_keys WHERE listing_id = p_listing_id AND status='free'), '[]'::jsonb)
  );
END $$;
GRANT EXECUTE ON FUNCTION public.klb_listing_keys_get(uuid) TO authenticated;

-- Продавец: сохранить список свободных ключей (в том порядке, как введены) и тумблер.
-- Проданные ключи не затрагиваются. Всего свободных ключей не больше 30.
CREATE OR REPLACE FUNCTION public.klb_listing_keys_save(p_listing_id uuid, p_keys text, p_enabled boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid(); l public.seller_listings%ROWTYPE;
  v_lines text[]; v_clean text[] := '{}'; v_line text; v_seq int; v_free int; v_dup int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO l FROM public.seller_listings WHERE id = p_listing_id FOR UPDATE;
  IF NOT FOUND OR l.seller_id <> v_uid THEN RAISE EXCEPTION 'Listing unavailable'; END IF;

  IF NOT p_enabled THEN
    UPDATE public.seller_listings SET auto_delivery = false WHERE id = p_listing_id;
    RETURN jsonb_build_object('auto_delivery', false);
  END IF;

  v_lines := regexp_split_to_array(replace(coalesce(p_keys,''), E'\r', ''), E'\n');
  FOREACH v_line IN ARRAY v_lines LOOP
    v_line := btrim(v_line);
    IF v_line = '' THEN CONTINUE; END IF;
    IF length(v_line) > 1000 THEN RAISE EXCEPTION 'Key is too long'; END IF;
    IF v_line = ANY (v_clean) THEN v_dup := v_dup + 1; CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM public.klb_listing_keys WHERE listing_id = p_listing_id AND status='sold' AND key_text = v_line) THEN
      v_dup := v_dup + 1; CONTINUE;
    END IF;
    v_clean := v_clean || v_line;
  END LOOP;
  IF coalesce(array_length(v_clean,1),0) = 0 THEN RAISE EXCEPTION 'Add at least one key'; END IF;
  IF array_length(v_clean,1) > 30 THEN RAISE EXCEPTION 'Maximum 30 keys at a time'; END IF;

  DELETE FROM public.klb_listing_keys WHERE listing_id = p_listing_id AND status = 'free';
  SELECT coalesce(max(seq),0) INTO v_seq FROM public.klb_listing_keys WHERE listing_id = p_listing_id;
  FOREACH v_line IN ARRAY v_clean LOOP
    v_seq := v_seq + 1;
    INSERT INTO public.klb_listing_keys(listing_id, seq, key_text) VALUES (p_listing_id, v_seq, v_line);
  END LOOP;
  v_free := array_length(v_clean,1);
  UPDATE public.seller_listings SET auto_delivery = true, stock = v_free WHERE id = p_listing_id;
  RETURN jsonb_build_object('auto_delivery', true, 'free', v_free, 'duplicates_skipped', v_dup);
END $$;
GRANT EXECUTE ON FUNCTION public.klb_listing_keys_save(uuid,text,boolean) TO authenticated;

-- Публично: у каких товаров включена автовыдача и есть ключи
CREATE OR REPLACE FUNCTION public.klb_auto_listing_ids()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
SELECT coalesce(jsonb_agg(l.id), '[]'::jsonb) FROM public.seller_listings l
WHERE l.auto_delivery AND l.status = 'active' AND l.stock > 0
$$;
GRANT EXECUTE ON FUNCTION public.klb_auto_listing_ids() TO anon, authenticated;

-- Выдача: срабатывает, когда для заказа создан чат сделки
CREATE OR REPLACE FUNCTION public.klb__auto_deliver()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  o public.marketplace_orders%ROWTYPE; l public.seller_listings%ROWTYPE;
  v_keys public.klb_listing_keys[]; k public.klb_listing_keys; v_body text := ''; v_n int := 0; v_free int;
BEGIN
  SELECT * INTO o FROM public.marketplace_orders WHERE id = NEW.order_id;
  IF NOT FOUND OR o.listing_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO l FROM public.seller_listings WHERE id = o.listing_id;
  IF NOT FOUND OR NOT l.auto_delivery THEN RETURN NEW; END IF;

  FOR k IN
    SELECT * FROM public.klb_listing_keys
    WHERE listing_id = o.listing_id AND status = 'free'
    ORDER BY seq LIMIT o.quantity FOR UPDATE SKIP LOCKED
  LOOP
    v_n := v_n + 1;
    UPDATE public.klb_listing_keys SET status='sold', order_id=o.id, sold_at=now() WHERE id = k.id;
    v_body := v_body || v_n::text || ') ' || k.key_text || E'\n';
  END LOOP;

  SELECT count(*) INTO v_free FROM public.klb_listing_keys WHERE listing_id = o.listing_id AND status='free';
  UPDATE public.seller_listings SET stock = least(v_free, 30) WHERE id = o.listing_id;

  IF v_n = 0 THEN
    INSERT INTO public.marketplace_messages(chat_id, sender_id, body)
    VALUES (NEW.id, o.seller_id, 'Автовыдача не сработала: ключи закончились. Продавец выдаст товар вручную в этом чате.');
  ELSE
    INSERT INTO public.marketplace_messages(chat_id, sender_id, body)
    VALUES (NEW.id, o.seller_id,
      '🔑 Автовыдача. Ваш товар:' || E'\n' || btrim(v_body, E'\n') || E'\n\n' ||
      'Проверьте товар и подтвердите получение. Если что-то не подошло, напишите в этот чат.');
    IF v_n >= o.quantity THEN
      UPDATE public.marketplace_orders SET status='seller_completed', seller_completed_at=now(), updated_at=now()
      WHERE id = o.id AND status = 'paid';
    ELSE
      INSERT INTO public.marketplace_messages(chat_id, sender_id, body)
      VALUES (NEW.id, o.seller_id, 'Выдана часть заказа: ' || v_n || ' из ' || o.quantity || '. Остальное продавец выдаст вручную.');
    END IF;
  END IF;

  IF v_free = 0 AND to_regclass('public.klb_user_notices') IS NOT NULL THEN
    EXECUTE 'INSERT INTO public.klb_user_notices(user_id, kind, title, body, listing_id) VALUES ($1,''stock'',$2,$3,$4)'
    USING o.seller_id, 'Ключи закончились: ' || left(l.title, 60), 'Добавь новые ключи в «Мои объявления» → «Автовыдача», иначе товар недоступен для покупки.', l.id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS klb_auto_deliver ON public.marketplace_chats;
CREATE TRIGGER klb_auto_deliver AFTER INSERT ON public.marketplace_chats
  FOR EACH ROW EXECUTE FUNCTION public.klb__auto_deliver();
