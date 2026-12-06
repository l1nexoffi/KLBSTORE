-- =====================================================================
-- KLB STORE · Этап 3: рефералка, снижение цены в избранном, розыгрыши, статистика продавца
-- Запускать в Supabase -> SQL Editor целиком (после KLB-REWARDS-1 и 2). Можно повторно.
-- =====================================================================

-- ---------- Уведомления внутри сайта ----------
CREATE TABLE IF NOT EXISTS public.klb_user_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'info',
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  listing_id uuid,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS klb_user_notices_user_idx ON public.klb_user_notices(user_id, is_read, created_at DESC);
ALTER TABLE public.klb_user_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_user_notices FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.klb_my_notices()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY n.created_at DESC), '[]'::jsonb)
FROM (SELECT id, kind, title, body, listing_id, is_read, created_at FROM public.klb_user_notices
      WHERE user_id = auth.uid() ORDER BY created_at DESC LIMIT 30) n
$$;
GRANT EXECUTE ON FUNCTION public.klb_my_notices() TO authenticated;

CREATE OR REPLACE FUNCTION public.klb_mark_notices_read()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
AS $$ UPDATE public.klb_user_notices SET is_read = true WHERE user_id = auth.uid() AND NOT is_read $$;
GRANT EXECUTE ON FUNCTION public.klb_mark_notices_read() TO authenticated;

-- ---------- Снижение цены товара из избранного ----------
CREATE OR REPLACE FUNCTION public.klb__price_drop_notice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.price < OLD.price AND NEW.status = 'active' THEN
    INSERT INTO public.klb_user_notices(user_id, kind, title, body, listing_id)
    SELECT f.user_id, 'price_drop', 'Цена снизилась: ' || left(NEW.title, 60),
           'Было ' || replace(trim(to_char(OLD.price, 'FM999G999G990')), ',', ' ') || ' ₽, стало ' || replace(trim(to_char(NEW.price, 'FM999G999G990')), ',', ' ') || ' ₽',
           NEW.id
    FROM public.seller_listing_favorites f
    WHERE f.listing_id = NEW.id AND f.user_id <> NEW.seller_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS klb_price_drop_notice ON public.seller_listings;
CREATE TRIGGER klb_price_drop_notice AFTER UPDATE OF price ON public.seller_listings
  FOR EACH ROW EXECUTE FUNCTION public.klb__price_drop_notice();

-- ---------- Реферальная программа ----------
CREATE TABLE IF NOT EXISTS public.klb_ref_codes (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS public.klb_referrals (
  referred_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','rewarded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  rewarded_at timestamptz,
  bonus_referrer numeric(14,2) NOT NULL DEFAULT 0,
  bonus_friend numeric(14,2) NOT NULL DEFAULT 0,
  CHECK (referred_id <> referrer_id)
);
CREATE INDEX IF NOT EXISTS klb_referrals_referrer_idx ON public.klb_referrals(referrer_id);
ALTER TABLE public.klb_ref_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.klb_referrals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_ref_codes, public.klb_referrals FROM anon, authenticated;

INSERT INTO public.klb_reward_settings(key,value,note) VALUES
 ('ref_bonus_referrer',50,'Реферал: бонус пригласившему (₽ на бонусный баланс)'),
 ('ref_bonus_friend',50,'Реферал: бонус приглашённому (₽ на бонусный баланс)'),
 ('ref_min_purchase',300,'Реферал: минимальная сумма первой покупки друга'),
 ('ref_max_per_user',20,'Реферал: максимум наград одному пригласившему')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.klb_my_referral()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_uid uuid := auth.uid(); v_code text; v_try int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT code INTO v_code FROM public.klb_ref_codes WHERE user_id = v_uid;
  WHILE v_code IS NULL AND v_try < 8 LOOP
    v_try := v_try + 1;
    v_code := upper(substr(md5(v_uid::text || clock_timestamp()::text || v_try::text), 1, 8));
    BEGIN
      INSERT INTO public.klb_ref_codes(user_id, code) VALUES (v_uid, v_code);
    EXCEPTION WHEN unique_violation THEN
      SELECT code INTO v_code FROM public.klb_ref_codes WHERE user_id = v_uid;
    END;
  END LOOP;
  RETURN jsonb_build_object(
    'code', v_code,
    'invited', (SELECT count(*) FROM public.klb_referrals WHERE referrer_id = v_uid),
    'rewarded', (SELECT count(*) FROM public.klb_referrals WHERE referrer_id = v_uid AND status='rewarded'),
    'earned', coalesce((SELECT sum(bonus_referrer) FROM public.klb_referrals WHERE referrer_id = v_uid AND status='rewarded'),0),
    'bonus_referrer', public.klb__setting('ref_bonus_referrer', 50),
    'bonus_friend', public.klb__setting('ref_bonus_friend', 50),
    'min_purchase', public.klb__setting('ref_min_purchase', 300),
    'my_referrer', EXISTS(SELECT 1 FROM public.klb_referrals WHERE referred_id = v_uid)
  );
END $$;
GRANT EXECUTE ON FUNCTION public.klb_my_referral() TO authenticated;

-- Привязать приглашение (один раз, только если нет завершённых покупок)
CREATE OR REPLACE FUNCTION public.klb_apply_referral(p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_uid uuid := auth.uid(); v_ref uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT user_id INTO v_ref FROM public.klb_ref_codes WHERE code = upper(trim(coalesce(p_code,'')));
  IF v_ref IS NULL THEN RAISE EXCEPTION 'Referral code not found'; END IF;
  IF v_ref = v_uid THEN RAISE EXCEPTION 'You cannot invite yourself'; END IF;
  IF EXISTS(SELECT 1 FROM public.klb_referrals WHERE referred_id = v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already');
  END IF;
  IF EXISTS(SELECT 1 FROM public.marketplace_orders WHERE buyer_id = v_uid AND status = 'completed') THEN
    RAISE EXCEPTION 'Referral is only for new buyers';
  END IF;
  INSERT INTO public.klb_referrals(referred_id, referrer_id) VALUES (v_uid, v_ref);
  RETURN jsonb_build_object('ok', true);
END $$;
GRANT EXECUTE ON FUNCTION public.klb_apply_referral(text) TO authenticated;

-- Награда после первой завершённой покупки друга
CREATE OR REPLACE FUNCTION public.klb__referral_reward()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE r public.klb_referrals%ROWTYPE; b1 numeric; b2 numeric;
BEGIN
  IF NEW.status <> 'completed' OR OLD.status = 'completed' THEN RETURN NEW; END IF;
  SELECT * INTO r FROM public.klb_referrals WHERE referred_id = NEW.buyer_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF NEW.gross_amount < public.klb__setting('ref_min_purchase', 300) THEN RETURN NEW; END IF;
  IF (SELECT count(*) FROM public.klb_referrals WHERE referrer_id = r.referrer_id AND status='rewarded')
       >= public.klb__setting('ref_max_per_user', 20) THEN RETURN NEW; END IF;
  b1 := public.klb__setting('ref_bonus_referrer', 50); b2 := public.klb__setting('ref_bonus_friend', 50);
  INSERT INTO public.wallets(user_id) VALUES (r.referrer_id) ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.wallets(user_id) VALUES (r.referred_id) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.wallets SET bonus_available = bonus_available + b1, updated_at = now() WHERE user_id = r.referrer_id;
  UPDATE public.wallets SET bonus_available = bonus_available + b2, updated_at = now() WHERE user_id = r.referred_id;
  INSERT INTO public.wallet_ledger(user_id, operation, amount, reference_id, note) VALUES
    (r.referrer_id, 'bonus_grant', b1, NEW.id, 'Бонус за приглашённого друга'),
    (r.referred_id, 'bonus_grant', b2, NEW.id, 'Бонус за первую покупку по приглашению');
  UPDATE public.klb_referrals SET status='rewarded', rewarded_at=now(), bonus_referrer=b1, bonus_friend=b2 WHERE referred_id = r.referred_id;
  INSERT INTO public.klb_user_notices(user_id, kind, title, body) VALUES
    (r.referrer_id, 'referral', 'Друг сделал первую покупку', 'Вам начислено ' || b1 || ' ₽ на бонусный баланс'),
    (r.referred_id, 'referral', 'Бонус за покупку по приглашению', 'Вам начислено ' || b2 || ' ₽ на бонусный баланс');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS klb_referral_reward ON public.marketplace_orders;
CREATE TRIGGER klb_referral_reward AFTER UPDATE OF status ON public.marketplace_orders
  FOR EACH ROW EXECUTE FUNCTION public.klb__referral_reward();

-- ---------- Розыгрыши ----------
CREATE TABLE IF NOT EXISTS public.klb_giveaways (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  prize text NOT NULL,
  description text NOT NULL DEFAULT '',
  ends_at timestamptz NOT NULL,
  winners_count integer NOT NULL DEFAULT 1 CHECK (winners_count BETWEEN 1 AND 50),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','drawn','cancelled')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  drawn_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.klb_giveaway_entries (
  giveaway_id uuid NOT NULL REFERENCES public.klb_giveaways(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_winner boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (giveaway_id, user_id)
);
ALTER TABLE public.klb_giveaways ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.klb_giveaway_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_giveaways, public.klb_giveaway_entries FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.klb_giveaways_list()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
SELECT coalesce(jsonb_agg(x ORDER BY (x->>'ends_at') DESC), '[]'::jsonb) FROM (
  SELECT jsonb_build_object(
    'id', g.id, 'title', g.title, 'prize', g.prize, 'description', g.description,
    'ends_at', g.ends_at, 'winners_count', g.winners_count, 'status', g.status,
    'entries', (SELECT count(*) FROM public.klb_giveaway_entries e WHERE e.giveaway_id = g.id),
    'joined', CASE WHEN auth.uid() IS NULL THEN false
               ELSE EXISTS(SELECT 1 FROM public.klb_giveaway_entries e WHERE e.giveaway_id = g.id AND e.user_id = auth.uid()) END,
    'won', CASE WHEN auth.uid() IS NULL THEN false
             ELSE EXISTS(SELECT 1 FROM public.klb_giveaway_entries e WHERE e.giveaway_id = g.id AND e.user_id = auth.uid() AND e.is_winner) END,
    'winners', CASE WHEN g.status = 'drawn' THEN
        (SELECT coalesce(jsonb_agg(CASE WHEN length(p.username) >= 2 THEN left(p.username,1)||'***'||right(p.username,1) ELSE '***' END), '[]'::jsonb)
         FROM public.klb_giveaway_entries e JOIN public.profiles p ON p.id = e.user_id
         WHERE e.giveaway_id = g.id AND e.is_winner)
      ELSE '[]'::jsonb END
  ) AS x
  FROM public.klb_giveaways g
  WHERE g.status = 'open' OR (g.status = 'drawn' AND g.drawn_at >= now() - interval '14 days')
) q
$$;
GRANT EXECUTE ON FUNCTION public.klb_giveaways_list() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.klb_join_giveaway(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE g public.klb_giveaways%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO g FROM public.klb_giveaways WHERE id = p_id;
  IF NOT FOUND OR g.status <> 'open' OR g.ends_at <= now() THEN RAISE EXCEPTION 'Giveaway is closed'; END IF;
  IF EXISTS(SELECT 1 FROM public.profiles WHERE id = auth.uid() AND status = 'blocked') THEN RAISE EXCEPTION 'Account is blocked'; END IF;
  INSERT INTO public.klb_giveaway_entries(giveaway_id, user_id) VALUES (p_id, auth.uid()) ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('ok', true, 'entries', (SELECT count(*) FROM public.klb_giveaway_entries WHERE giveaway_id = p_id));
END $$;
GRANT EXECUTE ON FUNCTION public.klb_join_giveaway(uuid) TO authenticated;

-- Админ
CREATE OR REPLACE FUNCTION public.klb_admin_giveaways()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id, 'title', g.title, 'prize', g.prize, 'ends_at', g.ends_at, 'winners_count', g.winners_count,
      'status', g.status, 'entries', (SELECT count(*) FROM public.klb_giveaway_entries e WHERE e.giveaway_id = g.id),
      'winners', (SELECT coalesce(jsonb_agg(p.username), '[]'::jsonb) FROM public.klb_giveaway_entries e
                  JOIN public.profiles p ON p.id = e.user_id WHERE e.giveaway_id = g.id AND e.is_winner)
    ) ORDER BY g.created_at DESC), '[]'::jsonb) FROM public.klb_giveaways g);
END $$;
GRANT EXECUTE ON FUNCTION public.klb_admin_giveaways() TO authenticated;

CREATE OR REPLACE FUNCTION public.klb_admin_create_giveaway(p_title text, p_prize text, p_description text, p_ends_at timestamptz, p_winners int)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v uuid;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  IF coalesce(trim(p_title),'') = '' OR coalesce(trim(p_prize),'') = '' THEN RAISE EXCEPTION 'Title and prize are required'; END IF;
  IF p_ends_at <= now() THEN RAISE EXCEPTION 'End date must be in the future'; END IF;
  INSERT INTO public.klb_giveaways(title, prize, description, ends_at, winners_count, created_by)
  VALUES (trim(p_title), trim(p_prize), coalesce(p_description,''), p_ends_at, greatest(least(coalesce(p_winners,1),50),1), auth.uid())
  RETURNING id INTO v;
  RETURN v;
END $$;
GRANT EXECUTE ON FUNCTION public.klb_admin_create_giveaway(text,text,text,timestamptz,int) TO authenticated;

CREATE OR REPLACE FUNCTION public.klb_admin_draw_giveaway(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE g public.klb_giveaways%ROWTYPE; v_n int;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  SELECT * INTO g FROM public.klb_giveaways WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR g.status <> 'open' THEN RAISE EXCEPTION 'Giveaway is closed'; END IF;
  UPDATE public.klb_giveaway_entries SET is_winner = true
  WHERE giveaway_id = p_id AND user_id IN (
    SELECT e.user_id FROM public.klb_giveaway_entries e
    JOIN public.profiles p ON p.id = e.user_id AND p.status <> 'blocked'
    WHERE e.giveaway_id = p_id ORDER BY random() LIMIT g.winners_count);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE public.klb_giveaways SET status='drawn', drawn_at=now() WHERE id = p_id;
  INSERT INTO public.klb_user_notices(user_id, kind, title, body)
  SELECT user_id, 'giveaway', 'Вы выиграли в розыгрыше!', g.title || ': ' || g.prize || '. Мы свяжемся с вами в чате поддержки.'
  FROM public.klb_giveaway_entries WHERE giveaway_id = p_id AND is_winner;
  RETURN jsonb_build_object('winners', v_n);
END $$;
GRANT EXECUTE ON FUNCTION public.klb_admin_draw_giveaway(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.klb_admin_cancel_giveaway(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  UPDATE public.klb_giveaways SET status='cancelled' WHERE id = p_id AND status='open';
END $$;
GRANT EXECUTE ON FUNCTION public.klb_admin_cancel_giveaway(uuid) TO authenticated;

-- ---------- Статистика продавца ----------
CREATE TABLE IF NOT EXISTS public.klb_listing_views (
  listing_id uuid NOT NULL REFERENCES public.seller_listings(id) ON DELETE CASCADE,
  day date NOT NULL,
  views integer NOT NULL DEFAULT 0,
  PRIMARY KEY (listing_id, day)
);
ALTER TABLE public.klb_listing_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_listing_views FROM anon, authenticated;

-- Клиент шлёт не более 40 товаров за раз и один раз в сутки на товар
CREATE OR REPLACE FUNCTION public.klb_track_views(p_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_day date := (now() AT TIME ZONE 'Europe/Moscow')::date;
BEGIN
  IF p_ids IS NULL OR array_length(p_ids,1) IS NULL THEN RETURN; END IF;
  INSERT INTO public.klb_listing_views(listing_id, day, views)
  SELECT l.id, v_day, 1 FROM public.seller_listings l
  WHERE l.id = ANY (p_ids[1:40]) AND l.status = 'active' AND l.seller_id IS DISTINCT FROM auth.uid()
  ON CONFLICT (listing_id, day) DO UPDATE SET views = public.klb_listing_views.views + 1;
END $$;
GRANT EXECUTE ON FUNCTION public.klb_track_views(uuid[]) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.klb_seller_stats(p_days int DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_uid uuid := auth.uid(); v_days int := greatest(least(coalesce(p_days,30),365),1); v_from timestamptz; v_sales int; v_rev numeric; v_views bigint;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  v_from := now() - make_interval(days => v_days);
  SELECT count(*), coalesce(sum(seller_net),0) INTO v_sales, v_rev
  FROM public.marketplace_orders WHERE seller_id = v_uid AND status = 'completed' AND created_at >= v_from;
  SELECT coalesce(sum(v.views),0) INTO v_views FROM public.klb_listing_views v
  JOIN public.seller_listings l ON l.id = v.listing_id
  WHERE l.seller_id = v_uid AND v.day >= (v_from AT TIME ZONE 'Europe/Moscow')::date;
  RETURN jsonb_build_object(
    'days', v_days, 'views', v_views, 'sales', v_sales, 'revenue', v_rev,
    'avg_check', CASE WHEN v_sales > 0 THEN round(v_rev / v_sales, 2) ELSE 0 END,
    'conversion', CASE WHEN v_views > 0 THEN least(round(100.0 * v_sales / v_views, 2), 100) ELSE 0 END,
    'listings', (SELECT coalesce(jsonb_agg(row ORDER BY (row->>'views')::int DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('id', l.id, 'title', l.title, 'price', l.price,
          'views', coalesce((SELECT sum(v.views) FROM public.klb_listing_views v WHERE v.listing_id = l.id AND v.day >= (v_from AT TIME ZONE 'Europe/Moscow')::date),0),
          'sales', (SELECT count(*) FROM public.marketplace_orders o WHERE o.listing_id = l.id AND o.status='completed' AND o.created_at >= v_from)) AS row
        FROM public.seller_listings l WHERE l.seller_id = v_uid AND l.status IN ('active','paused') LIMIT 50) t)
  );
END $$;
GRANT EXECUTE ON FUNCTION public.klb_seller_stats(int) TO authenticated;
