-- =====================================================================
-- KLB STORE: этап 1 — ежедневный бесплатный кейс и «Новогодний праздник».
-- Запустить один раз в Supabase SQL Editor (можно перезапускать).
-- Ничего не удаляет. Требует уже установленные: marketplace-bonus-balance.sql,
-- marketplace-promo-redemption.sql, marketplace-referral-partners.sql,
-- KLB-UPDATE-CHAT-PRESENCE-ADMIN.sql.
--
-- Все шансы и суммы лежат в таблице klb_reward_prizes, лимиты в klb_reward_settings,
-- даты акции в klb_reward_campaign: их можно менять в Table Editor без кода.
-- Деньги за призы начисляются ТОЛЬКО на бонусный баланс (его нельзя вывести).
-- =====================================================================

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.marketplace_orders') IS NULL
     OR to_regclass('public.marketplace_promo_codes') IS NULL
     OR to_regclass('public.marketplace_promo_activations') IS NULL
     OR to_regclass('public.marketplace_partner_earnings') IS NULL
     OR to_regclass('public.klb_moderator_activity') IS NULL THEN
    RAISE EXCEPTION 'Сначала установи основные SQL маркетплейса (промокоды, партнёрская программа) и KLB-UPDATE-CHAT-PRESENCE-ADMIN.sql';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'wallets' AND column_name = 'bonus_available') THEN
    RAISE EXCEPTION 'Сначала установи marketplace-bonus-balance.sql (бонусный баланс)';
  END IF;
END;
$preflight$;

-- ---------------------------------------------------------------------
-- 1. Призы, настройки, кампания
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.klb_reward_prizes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool text NOT NULL CHECK (pool IN ('daily', 'gift')),
  slug text NOT NULL,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('nothing', 'discount', 'bonus', 'manual')),
  value_min numeric(12,2) NOT NULL DEFAULT 0 CHECK (value_min >= 0),
  value_max numeric(12,2) NOT NULL DEFAULT 0 CHECK (value_max >= value_min),
  weight numeric(10,3) NOT NULL CHECK (weight >= 0),
  is_active boolean NOT NULL DEFAULT true,
  sort integer NOT NULL DEFAULT 0,
  UNIQUE (pool, slug)
);

CREATE TABLE IF NOT EXISTS public.klb_reward_settings (
  key text PRIMARY KEY,
  value numeric NOT NULL,
  note text
);

CREATE TABLE IF NOT EXISTS public.klb_reward_campaign (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  daily_enabled boolean NOT NULL DEFAULT true,
  gift_enabled boolean NOT NULL DEFAULT true,
  gift_start timestamptz NOT NULL DEFAULT '2026-12-01 00:00:00+03',
  gift_end timestamptz NOT NULL DEFAULT '2027-01-15 00:00:00+03'
);

CREATE TABLE IF NOT EXISTS public.klb_reward_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('daily', 'gift', 'referral', 'giveaway')),
  prize_id uuid REFERENCES public.klb_reward_prizes(id) ON DELETE SET NULL,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('nothing', 'discount', 'bonus', 'manual')),
  value numeric(12,2) NOT NULL DEFAULT 0,
  promo_code text,
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'pending', 'delivered')),
  admin_note text,
  delivered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS klb_reward_grants_user_idx ON public.klb_reward_grants(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS klb_reward_grants_pending_idx ON public.klb_reward_grants(status) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.klb_daily_claims (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  claim_day date NOT NULL,
  streak integer NOT NULL CHECK (streak >= 1),
  grant_id uuid REFERENCES public.klb_reward_grants(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, claim_day)
);

CREATE TABLE IF NOT EXISTS public.klb_gift_claims (
  order_id uuid PRIMARY KEY REFERENCES public.marketplace_orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  grant_id uuid REFERENCES public.klb_reward_grants(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS klb_gift_claims_user_idx ON public.klb_gift_claims(user_id, created_at DESC);

ALTER TABLE public.klb_reward_prizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.klb_reward_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.klb_reward_campaign ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.klb_reward_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.klb_daily_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.klb_gift_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_reward_prizes, public.klb_reward_settings, public.klb_reward_campaign,
  public.klb_reward_grants, public.klb_daily_claims, public.klb_gift_claims FROM anon, authenticated;

INSERT INTO public.klb_reward_campaign(id) VALUES (true) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.klb_reward_settings(key, value, note) VALUES
  ('gift_min_purchase', 300, 'Минимальная сумма завершённого заказа для подарка, ₽'),
  ('gift_max_per_day', 3, 'Сколько подарков один человек может открыть за сутки'),
  ('daily_bonus_budget', 5000, 'Дневной бюджет бонусных призов на всех, ₽. Когда исчерпан, денежные призы не выпадают'),
  ('daily_requires_purchase', 1, '1 = для кейса нужна хотя бы одна завершённая покупка, 0 = без условий'),
  ('discount_days', 14, 'Сколько дней действует промокод-скидка из приза'),
  ('streak_mult_3', 0.8, 'Множитель шанса «ничего» при серии от 3 дней'),
  ('streak_mult_5', 0.6, 'Множитель шанса «ничего» при серии от 5 дней'),
  ('streak_mult_7', 0.4, 'Множитель шанса «ничего» при серии от 7 дней')
ON CONFLICT (key) DO NOTHING;

-- Призы. Вес = шанс в процентах (сумма по пулу = 100).
INSERT INTO public.klb_reward_prizes(pool, slug, title, kind, value_min, value_max, weight, sort) VALUES
  ('daily', 'nothing',   'В этот раз без приза',                    'nothing',  0,   0,   65.9, 90),
  ('daily', 'discount3', 'Скидка 3% на следующую покупку',          'discount', 3,   3,   25,   10),
  ('daily', 'bonus250',  '250 ₽ на бонусный баланс',                'bonus',    250, 250, 5,    20),
  ('daily', 'bonus400',  '400 ₽ на бонусный баланс',                'bonus',    400, 400, 4,    30),
  ('daily', 'free_item', 'Любой товар бесплатно от продавца KLB Store', 'manual', 0, 0,  0.1,  40),
  ('gift', 'discount',   'Скидка от 1% до 5% на следующую покупку', 'discount', 1,   5,   44.9, 10),
  ('gift', 'bonus100',   '100 ₽ на бонусный баланс',                'bonus',    100, 100, 15.5, 20),
  ('gift', 'bonus150',   '150 ₽ на бонусный баланс',                'bonus',    150, 150, 9.6,  30),
  ('gift', 'bonus200',   '200 ₽ на бонусный баланс',                'bonus',    200, 200, 9,    40),
  ('gift', 'bonus250',   '250 ₽ на бонусный баланс',                'bonus',    250, 250, 8.5,  50),
  ('gift', 'chatgpt_go', 'Подписка ChatGPT Go',                     'manual',   0,   0,   6.9,  60),
  ('gift', 'chatgpt_plus', 'Подписка ChatGPT Plus',                 'manual',   0,   0,   5.5,  70),
  ('gift', 'free_item',  'Любой товар на выбор от продавца KLB Store', 'manual', 0,  0,   0.1,  80)
ON CONFLICT (pool, slug) DO NOTHING;

-- ---------------------------------------------------------------------
-- 2. Служебные функции
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.klb__setting(p_key text, p_default numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT coalesce((SELECT value FROM public.klb_reward_settings WHERE key = p_key), p_default) $$;

CREATE OR REPLACE FUNCTION public.klb__msk_today()
RETURNS date LANGUAGE sql STABLE
AS $$ SELECT (now() AT TIME ZONE 'Europe/Moscow')::date $$;

-- Множитель шанса «ничего» в зависимости от серии дней.
CREATE OR REPLACE FUNCTION public.klb__streak_mult(p_streak integer)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT CASE
  WHEN p_streak >= 7 THEN public.klb__setting('streak_mult_7', 0.4)
  WHEN p_streak >= 5 THEN public.klb__setting('streak_mult_5', 0.6)
  WHEN p_streak >= 3 THEN public.klb__setting('streak_mult_3', 0.8)
  ELSE 1 END $$;

-- Сколько бонусов уже выдано сегодня (по Москве).
CREATE OR REPLACE FUNCTION public.klb__bonus_spent_today()
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT coalesce(sum(value), 0) FROM public.klb_reward_grants
      WHERE kind = 'bonus' AND (created_at AT TIME ZONE 'Europe/Moscow')::date = public.klb__msk_today() $$;

-- Шансы пула в процентах с учётом множителя «ничего» и остатка бюджета.
CREATE OR REPLACE FUNCTION public.klb__pool_odds(p_pool text, p_mult numeric, p_budget_left numeric)
RETURNS TABLE(id uuid, title text, kind text, chance numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  WITH w AS (
    SELECT p.id, p.title, p.kind, p.sort,
           CASE WHEN p.kind = 'nothing' THEN p.weight * p_mult ELSE p.weight END AS w
    FROM public.klb_reward_prizes p
    WHERE p.pool = p_pool AND p.is_active AND p.weight > 0
      AND NOT (p.kind = 'bonus' AND p.value_max > p_budget_left)
  )
  SELECT w.id, w.title, w.kind,
         round(w.w * 100 / nullif(sum(w.w) OVER (), 0), 2) AS chance
  FROM w ORDER BY w.sort, w.title
$$;

CREATE OR REPLACE FUNCTION public.klb__pick_prize(p_pool text, p_mult numeric, p_budget_left numeric)
RETURNS public.klb_reward_prizes
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
DECLARE
  r public.klb_reward_prizes; v_total numeric := 0; v_roll numeric; v_acc numeric := 0; v_w numeric;
  v_last public.klb_reward_prizes;
BEGIN
  FOR r IN SELECT * FROM public.klb_reward_prizes
           WHERE pool = p_pool AND is_active AND weight > 0
             AND NOT (kind = 'bonus' AND value_max > p_budget_left)
           ORDER BY sort, id
  LOOP
    v_total := v_total + CASE WHEN r.kind = 'nothing' THEN r.weight * p_mult ELSE r.weight END;
  END LOOP;
  IF v_total <= 0 THEN RETURN NULL; END IF;
  v_roll := random() * v_total;
  FOR r IN SELECT * FROM public.klb_reward_prizes
           WHERE pool = p_pool AND is_active AND weight > 0
             AND NOT (kind = 'bonus' AND value_max > p_budget_left)
           ORDER BY sort, id
  LOOP
    v_w := CASE WHEN r.kind = 'nothing' THEN r.weight * p_mult ELSE r.weight END;
    v_acc := v_acc + v_w;
    v_last := r;
    IF v_roll < v_acc THEN RETURN r; END IF;
  END LOOP;
  RETURN v_last;
END;
$function$;

-- Выдача приза: скидка = персональный промокод, бонус = бонусный баланс, остальное вручную.
CREATE OR REPLACE FUNCTION public.klb__apply_prize(p_user uuid, p_prize public.klb_reward_prizes, p_source text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
DECLARE
  v_value numeric(12,2) := 0; v_code text; v_promo_id uuid; v_activated boolean := false;
  v_grant_id uuid := gen_random_uuid(); v_status text := 'issued'; v_title text := p_prize.title;
BEGIN
  IF p_prize.kind = 'discount' THEN
    v_value := floor(random() * (p_prize.value_max - p_prize.value_min + 1))::int + p_prize.value_min;
    v_value := least(greatest(v_value, 1), 50);
    v_title := 'Скидка ' || v_value::int::text || '% на следующую покупку';
    v_code := 'GIFT-' || upper(substr(md5(random()::text || clock_timestamp()::text || p_user::text), 1, 8));
    INSERT INTO public.marketplace_promo_codes(code, discount_type, discount_value, max_uses, expires_at, is_active, promo_name)
    VALUES (v_code, 'percent', v_value, 1,
            now() + (public.klb__setting('discount_days', 14) || ' days')::interval, true, 'Подарок KLB STORE')
    RETURNING id INTO v_promo_id;
    INSERT INTO public.marketplace_promo_activations(user_id, promo_code_id, activated_at)
    VALUES (p_user, v_promo_id, now()) ON CONFLICT (user_id) DO NOTHING;
    v_activated := EXISTS (SELECT 1 FROM public.marketplace_promo_activations
                           WHERE user_id = p_user AND promo_code_id = v_promo_id);
  ELSIF p_prize.kind = 'bonus' THEN
    v_value := p_prize.value_min;
    INSERT INTO public.wallets(user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;
    UPDATE public.wallets SET bonus_available = bonus_available + v_value, updated_at = now() WHERE user_id = p_user;
    INSERT INTO public.wallet_ledger(user_id, operation, amount, reference_id, note)
    VALUES (p_user, 'bonus_grant', v_value, v_grant_id, 'Приз KLB STORE: ' || p_prize.title);
  ELSIF p_prize.kind = 'manual' THEN
    v_status := 'pending';
  END IF;

  INSERT INTO public.klb_reward_grants(id, user_id, source, prize_id, title, kind, value, promo_code, status)
  VALUES (v_grant_id, p_user, p_source, p_prize.id, v_title, p_prize.kind, v_value, v_code, v_status);

  RETURN jsonb_build_object(
    'grant_id', v_grant_id, 'title', v_title, 'kind', p_prize.kind, 'value', v_value,
    'promo_code', v_code, 'promo_activated', v_activated, 'status', v_status
  );
END;
$function$;

-- ---------------------------------------------------------------------
-- 3. Обзор для сайта
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.klb_rewards_overview()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
DECLARE
  v_me uuid := auth.uid(); v_today date := public.klb__msk_today();
  v_camp public.klb_reward_campaign%ROWTYPE;
  v_today_claim public.klb_daily_claims%ROWTYPE; v_last public.klb_daily_claims%ROWTYPE;
  v_streak integer := 0; v_next_streak integer := 1;
  v_need boolean; v_has_purchase boolean; v_can boolean; v_reason text;
  v_budget_left numeric; v_min numeric; v_gift_avail integer := 0; v_gift_today integer := 0;
  v_max_gifts integer; v_daily_odds jsonb; v_gift_odds jsonb; v_recent jsonb; v_today_grant jsonb;
BEGIN
  SELECT * INTO v_camp FROM public.klb_reward_campaign WHERE id = true;
  v_budget_left := greatest(public.klb__setting('daily_bonus_budget', 5000) - public.klb__bonus_spent_today(), 0);
  v_min := public.klb__setting('gift_min_purchase', 300);
  v_max_gifts := public.klb__setting('gift_max_per_day', 3)::int;
  v_need := public.klb__setting('daily_requires_purchase', 1) >= 1;

  IF v_me IS NOT NULL THEN
    SELECT * INTO v_today_claim FROM public.klb_daily_claims WHERE user_id = v_me AND claim_day = v_today;
    SELECT * INTO v_last FROM public.klb_daily_claims WHERE user_id = v_me ORDER BY claim_day DESC LIMIT 1;
    IF v_today_claim.user_id IS NOT NULL THEN
      v_streak := v_today_claim.streak; v_next_streak := v_streak + 1;
    ELSIF v_last.user_id IS NOT NULL AND v_last.claim_day = v_today - 1 THEN
      v_streak := v_last.streak; v_next_streak := v_streak + 1;
    END IF;
    SELECT EXISTS (SELECT 1 FROM public.marketplace_orders WHERE buyer_id = v_me AND status = 'completed')
      INTO v_has_purchase;

    SELECT count(*)::int INTO v_gift_avail
    FROM public.marketplace_orders o
    WHERE o.buyer_id = v_me AND o.status = 'completed' AND o.gross_amount >= v_min
      AND coalesce(o.buyer_confirmed_at, o.updated_at) >= v_camp.gift_start
      AND NOT EXISTS (SELECT 1 FROM public.klb_gift_claims g WHERE g.order_id = o.id);
    SELECT count(*)::int INTO v_gift_today FROM public.klb_gift_claims g
    WHERE g.user_id = v_me AND (g.created_at AT TIME ZONE 'Europe/Moscow')::date = v_today;
    SELECT jsonb_build_object('title', g.title, 'kind', g.kind, 'value', g.value, 'promo_code', g.promo_code)
      INTO v_today_grant
    FROM public.klb_reward_grants g WHERE g.id = v_today_claim.grant_id;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'source', g.source, 'title', g.title, 'kind', g.kind, 'value', g.value,
        'promo_code', g.promo_code, 'status', g.status, 'created_at', g.created_at
      ) ORDER BY g.created_at DESC), '[]'::jsonb) INTO v_recent
    FROM (SELECT * FROM public.klb_reward_grants WHERE user_id = v_me AND kind <> 'nothing'
          ORDER BY created_at DESC LIMIT 15) g;
  ELSE
    v_has_purchase := false; v_recent := '[]'::jsonb;
  END IF;

  v_can := v_me IS NOT NULL AND v_camp.daily_enabled AND v_today_claim.user_id IS NULL AND (NOT v_need OR v_has_purchase);
  v_reason := CASE
    WHEN v_me IS NULL THEN 'login'
    WHEN NOT v_camp.daily_enabled THEN 'disabled'
    WHEN v_today_claim.user_id IS NOT NULL THEN 'claimed'
    WHEN v_need AND NOT v_has_purchase THEN 'need_purchase'
    ELSE NULL END;

  SELECT coalesce(jsonb_agg(jsonb_build_object('title', o.title, 'kind', o.kind, 'chance', o.chance)), '[]'::jsonb)
    INTO v_daily_odds FROM public.klb__pool_odds('daily', public.klb__streak_mult(v_next_streak), v_budget_left) o;
  SELECT coalesce(jsonb_agg(jsonb_build_object('title', o.title, 'kind', o.kind, 'chance', o.chance)), '[]'::jsonb)
    INTO v_gift_odds FROM public.klb__pool_odds('gift', 1, v_budget_left) o;

  RETURN jsonb_build_object(
    'daily', jsonb_build_object(
      'can_open', v_can, 'reason', v_reason, 'streak', v_streak, 'next_streak', v_next_streak,
      'next_open_at', ((v_today + 1)::timestamp AT TIME ZONE 'Europe/Moscow'),
      'today_grant', v_today_grant, 'odds', v_daily_odds,
      'streak_steps', jsonb_build_array(3, 5, 7)),
    'gift', jsonb_build_object(
      'enabled', v_camp.gift_enabled AND now() >= v_camp.gift_start AND now() < v_camp.gift_end,
      'ends_at', v_camp.gift_end, 'available', v_gift_avail, 'opened_today', v_gift_today,
      'max_per_day', v_max_gifts, 'min_purchase', v_min, 'odds', v_gift_odds),
    'recent', v_recent
  );
END;
$function$;

-- ---------------------------------------------------------------------
-- 4. Открытие ежедневного кейса
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.klb_open_daily_case()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
DECLARE
  v_me uuid := auth.uid(); v_today date := public.klb__msk_today();
  v_camp public.klb_reward_campaign%ROWTYPE; v_last public.klb_daily_claims%ROWTYPE;
  v_streak integer := 1; v_prize public.klb_reward_prizes; v_result jsonb; v_status text;
  v_budget_left numeric;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT status INTO v_status FROM public.profiles WHERE id = v_me;
  IF v_status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'Account is blocked'; END IF;
  SELECT * INTO v_camp FROM public.klb_reward_campaign WHERE id = true;
  IF NOT v_camp.daily_enabled THEN RAISE EXCEPTION 'Reward campaign disabled'; END IF;
  IF public.klb__setting('daily_requires_purchase', 1) >= 1 AND NOT EXISTS (
       SELECT 1 FROM public.marketplace_orders WHERE buyer_id = v_me AND status = 'completed') THEN
    RAISE EXCEPTION 'Purchase required for daily case';
  END IF;
  -- защита от одновременных нажатий
  PERFORM pg_advisory_xact_lock(hashtext('klb_daily:' || v_me::text));
  IF EXISTS (SELECT 1 FROM public.klb_daily_claims WHERE user_id = v_me AND claim_day = v_today) THEN
    RAISE EXCEPTION 'Daily case already opened';
  END IF;
  SELECT * INTO v_last FROM public.klb_daily_claims WHERE user_id = v_me ORDER BY claim_day DESC LIMIT 1;
  IF v_last.user_id IS NOT NULL AND v_last.claim_day = v_today - 1 THEN v_streak := v_last.streak + 1; END IF;

  v_budget_left := greatest(public.klb__setting('daily_bonus_budget', 5000) - public.klb__bonus_spent_today(), 0);
  v_prize := public.klb__pick_prize('daily', public.klb__streak_mult(v_streak), v_budget_left);
  IF v_prize.id IS NULL THEN RAISE EXCEPTION 'No prizes configured'; END IF;
  v_result := public.klb__apply_prize(v_me, v_prize, 'daily');
  INSERT INTO public.klb_daily_claims(user_id, claim_day, streak, grant_id)
  VALUES (v_me, v_today, v_streak, (v_result->>'grant_id')::uuid);
  RETURN v_result || jsonb_build_object('streak', v_streak);
END;
$function$;

-- ---------------------------------------------------------------------
-- 5. Новогодний подарок за завершённую покупку от N рублей
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.klb_open_gift_box()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
DECLARE
  v_me uuid := auth.uid(); v_camp public.klb_reward_campaign%ROWTYPE;
  v_min numeric; v_order_id uuid; v_status text; v_today_cnt integer; v_prize public.klb_reward_prizes;
  v_result jsonb; v_budget_left numeric;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT status INTO v_status FROM public.profiles WHERE id = v_me;
  IF v_status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'Account is blocked'; END IF;
  SELECT * INTO v_camp FROM public.klb_reward_campaign WHERE id = true;
  IF NOT v_camp.gift_enabled OR now() < v_camp.gift_start OR now() >= v_camp.gift_end THEN
    RAISE EXCEPTION 'Gift campaign is not active';
  END IF;
  v_min := public.klb__setting('gift_min_purchase', 300);
  PERFORM pg_advisory_xact_lock(hashtext('klb_gift:' || v_me::text));

  SELECT count(*)::int INTO v_today_cnt FROM public.klb_gift_claims g
  WHERE g.user_id = v_me AND (g.created_at AT TIME ZONE 'Europe/Moscow')::date = public.klb__msk_today();
  IF v_today_cnt >= public.klb__setting('gift_max_per_day', 3)::int THEN
    RAISE EXCEPTION 'Gift daily limit reached';
  END IF;

  SELECT o.id INTO v_order_id
  FROM public.marketplace_orders o
  WHERE o.buyer_id = v_me AND o.status = 'completed' AND o.gross_amount >= v_min
    AND coalesce(o.buyer_confirmed_at, o.updated_at) >= v_camp.gift_start
    AND NOT EXISTS (SELECT 1 FROM public.klb_gift_claims g WHERE g.order_id = o.id)
  ORDER BY o.created_at LIMIT 1;
  IF v_order_id IS NULL THEN RAISE EXCEPTION 'No gifts available'; END IF;

  v_budget_left := greatest(public.klb__setting('daily_bonus_budget', 5000) - public.klb__bonus_spent_today(), 0);
  v_prize := public.klb__pick_prize('gift', 1, v_budget_left);
  IF v_prize.id IS NULL THEN RAISE EXCEPTION 'No prizes configured'; END IF;
  v_result := public.klb__apply_prize(v_me, v_prize, 'gift');
  INSERT INTO public.klb_gift_claims(order_id, user_id, grant_id)
  VALUES (v_order_id, v_me, (v_result->>'grant_id')::uuid);
  RETURN v_result;
END;
$function$;

-- ---------------------------------------------------------------------
-- 6. Админ: призы, которые нужно выдать вручную
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.klb_admin_pending_prizes()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin only'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', g.id, 'user_id', g.user_id, 'username', p.username, 'title', g.title,
      'source', g.source, 'status', g.status, 'admin_note', g.admin_note,
      'created_at', g.created_at, 'delivered_at', g.delivered_at
    ) ORDER BY (g.status = 'pending') DESC, g.created_at DESC)
    FROM (SELECT * FROM public.klb_reward_grants WHERE kind = 'manual'
          ORDER BY (status = 'pending') DESC, created_at DESC LIMIT 100) g
    JOIN public.profiles p ON p.id = g.user_id
  ), '[]'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.klb_admin_deliver_prize(p_grant_id uuid, p_note text DEFAULT '')
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin only'; END IF;
  UPDATE public.klb_reward_grants
  SET status = 'delivered', delivered_at = now(), delivered_by = auth.uid(),
      admin_note = nullif(left(trim(coalesce(p_note, '')), 300), '')
  WHERE id = p_grant_id AND kind = 'manual' AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Prize not found or already delivered'; END IF;
  INSERT INTO public.klb_moderator_activity(moderator_id, action, target_id)
  VALUES (auth.uid(), 'prize_delivered', p_grant_id);
END;
$function$;

-- ---------------------------------------------------------------------
-- 7. ИСПРАВЛЕНИЕ: подтверждение сделки админом теперь платит и партнёрскую комиссию,
--    как обычное подтверждение покупателем.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.klb_staff_force_complete_order(p_order_id uuid, p_note text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
DECLARE
  v_order public.marketplace_orders%ROWTYPE;
  v_chat_id uuid; v_message_id uuid; v_earning_id uuid;
  v_partner_debt numeric(14,2) := 0; v_debt_recovered numeric(14,2) := 0; v_partner_credit numeric(14,2) := 0;
BEGIN
  IF NOT (public.is_admin() OR public.klb_is_moderator_level_two()) THEN
    RAISE EXCEPTION 'Moderator level 2 required';
  END IF;
  SELECT * INTO v_order FROM public.marketplace_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order unavailable'; END IF;
  IF v_order.status NOT IN ('paid', 'seller_completed') THEN
    RAISE EXCEPTION 'Order cannot be force-completed';
  END IF;

  UPDATE public.wallets SET escrow = escrow - v_order.gross_amount, updated_at = now()
  WHERE user_id = v_order.buyer_id AND escrow >= v_order.gross_amount;
  IF NOT FOUND THEN RAISE EXCEPTION 'Escrow balance mismatch'; END IF;

  INSERT INTO public.wallets(user_id) VALUES (v_order.seller_id) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.wallets SET available = available + v_order.seller_net, updated_at = now()
  WHERE user_id = v_order.seller_id;

  INSERT INTO public.wallet_ledger(user_id, operation, amount, reference_id, note)
  VALUES
    (v_order.seller_id, 'sale', v_order.gross_amount, v_order.id, 'Продажа: сумма до комиссии сервиса'),
    (v_order.seller_id, 'commission', -v_order.commission_amount, v_order.id, 'Комиссия KLB STORE — 5%');

  INSERT INTO public.platform_commissions(order_id, seller_id, gross_amount, commission_rate, commission_amount)
  VALUES (v_order.id, v_order.seller_id, v_order.gross_amount, v_order.commission_rate, v_order.commission_amount);

  UPDATE public.marketplace_orders
  SET status = 'completed', seller_completed_at = coalesce(seller_completed_at, now()),
      buyer_confirmed_at = now(), updated_at = now()
  WHERE id = p_order_id;

  IF v_order.partner_user_id IS NOT NULL AND v_order.partner_commission_amount > 0 THEN
    INSERT INTO public.marketplace_partner_earnings(
      partner_user_id, buyer_id, promo_code_id, order_id, promo_code,
      order_list_amount, customer_discount, partner_commission_percent, commission_amount, status
    ) VALUES (
      v_order.partner_user_id, v_order.buyer_id, v_order.partner_promo_code_id,
      v_order.id, coalesce(v_order.partner_promo_code, 'REFERRAL'),
      coalesce(v_order.list_amount, v_order.gross_amount + coalesce(v_order.promo_discount, 0)),
      coalesce(v_order.promo_discount, 0), v_order.partner_commission_percent,
      v_order.partner_commission_amount, 'credited'
    ) ON CONFLICT (order_id) DO NOTHING
    RETURNING id INTO v_earning_id;

    IF v_earning_id IS NOT NULL THEN
      INSERT INTO public.wallets(user_id) VALUES (v_order.partner_user_id) ON CONFLICT (user_id) DO NOTHING;
      SELECT outstanding_debt INTO v_partner_debt
      FROM public.marketplace_partners WHERE user_id = v_order.partner_user_id FOR UPDATE;
      v_debt_recovered := LEAST(coalesce(v_partner_debt, 0), v_order.partner_commission_amount);
      v_partner_credit := v_order.partner_commission_amount - v_debt_recovered;
      IF v_debt_recovered > 0 THEN
        UPDATE public.marketplace_partners
        SET outstanding_debt = GREATEST(0, outstanding_debt - v_debt_recovered), updated_at = now()
        WHERE user_id = v_order.partner_user_id;
      END IF;
      IF v_partner_credit > 0 THEN
        UPDATE public.wallets SET available = available + v_partner_credit, updated_at = now()
        WHERE user_id = v_order.partner_user_id;
        INSERT INTO public.wallet_ledger(user_id, operation, amount, reference_id, note)
        VALUES (v_order.partner_user_id, 'partner_commission', v_partner_credit, v_order.id,
          'Партнёрская комиссия по промокоду ' || coalesce(v_order.partner_promo_code, '')
          || '; начислено ' || v_order.partner_commission_amount::text || ' ₽'
          || CASE WHEN v_debt_recovered > 0 THEN ', погашение долга ' || v_debt_recovered::text || ' ₽' ELSE '' END);
      END IF;
      UPDATE public.marketplace_partner_earnings
      SET credited_amount = v_partner_credit, debt_recovered = v_debt_recovered WHERE id = v_earning_id;
    END IF;
  END IF;

  SELECT id INTO v_chat_id FROM public.marketplace_chats WHERE order_id = p_order_id;
  IF v_chat_id IS NOT NULL THEN
    INSERT INTO public.marketplace_messages(chat_id, sender_id, body)
    VALUES (v_chat_id, auth.uid(),
      'Администрация проверила переписку и подтвердила сделку за покупателя. Продавцу начислено '
      || v_order.seller_net::text || ' ₽ после комиссии 5%.'
      || CASE WHEN trim(coalesce(p_note, '')) <> '' THEN ' Комментарий: ' || trim(p_note) ELSE '' END)
    RETURNING id INTO v_message_id;
  END IF;

  INSERT INTO public.klb_moderator_activity(moderator_id, action, target_id)
  VALUES (auth.uid(), 'order_force_completed', p_order_id);

  RETURN jsonb_build_object(
    'order_id', v_order.id, 'chat_id', v_chat_id, 'message_id', v_message_id,
    'seller_net', v_order.seller_net, 'status', 'completed'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.klb__setting(text, numeric), public.klb__msk_today(), public.klb__streak_mult(integer),
  public.klb__bonus_spent_today(), public.klb__pool_odds(text, numeric, numeric),
  public.klb__pick_prize(text, numeric, numeric), public.klb__apply_prize(uuid, public.klb_reward_prizes, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.klb_rewards_overview(), public.klb_open_daily_case(), public.klb_open_gift_box(),
  public.klb_admin_pending_prizes(), public.klb_admin_deliver_prize(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.klb_rewards_overview(), public.klb_open_daily_case(), public.klb_open_gift_box(),
  public.klb_admin_pending_prizes(), public.klb_admin_deliver_prize(uuid, text) TO authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';

-- Проверка: шансы по пулам должны давать 100.
SELECT pool, round(sum(weight), 2) AS sum_of_chances, count(*) AS prizes FROM public.klb_reward_prizes GROUP BY pool ORDER BY pool;
-- =====================================================================
-- KLB STORE · Этап 2: бейджи продавцов, топ недели, лента покупок, счётчики
-- Запускать в Supabase -> SQL Editor целиком. Можно запускать повторно.
-- =====================================================================

-- Проверенные продавцы (ставит админ)
CREATE TABLE IF NOT EXISTS public.klb_seller_verified (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  verified_by uuid,
  verified_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.klb_seller_verified ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_seller_verified FROM anon, authenticated;

-- Настройки (меняются в Table Editor)
CREATE TABLE IF NOT EXISTS public.klb_badge_settings (
  key text PRIMARY KEY, value numeric NOT NULL, note text NOT NULL DEFAULT ''
);
ALTER TABLE public.klb_badge_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_badge_settings FROM anon, authenticated;
INSERT INTO public.klb_badge_settings(key,value,note) VALUES
 ('fast_minutes',15,'«Быстрая выдача»: средняя выдача товара не дольше N минут'),
 ('fast_min_deals',3,'«Быстрая выдача»: минимум завершённых сделок'),
 ('deals_badge',100,'«100 сделок»: сколько завершённых сделок'),
 ('top_count',3,'Сколько продавцов получают «Топ недели»'),
 ('feed_limit',10,'Сколько покупок в ленте на главной'),
 ('online_minutes',2,'Сколько минут считать пользователя «в сети»')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.klb__bset(p_key text, p_def numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT coalesce((SELECT value FROM public.klb_badge_settings WHERE key=p_key), p_def) $$;
REVOKE ALL ON FUNCTION public.klb__bset(text,numeric) FROM PUBLIC, anon, authenticated;

-- Бейджи всех продавцов: [{seller_id, fast, deals, deals100, top, verified}]
CREATE OR REPLACE FUNCTION public.klb_seller_badges()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
WITH done AS (
  SELECT seller_id,
         count(*) AS deals,
         count(*) FILTER (WHERE seller_completed_at IS NOT NULL) AS timed,
         avg(extract(epoch FROM (seller_completed_at - created_at))/60.0)
           FILTER (WHERE seller_completed_at IS NOT NULL) AS avg_min
  FROM public.marketplace_orders WHERE status='completed' GROUP BY seller_id
), week AS (
  SELECT seller_id, count(*) AS n, sum(gross_amount) AS amt
  FROM public.marketplace_orders
  WHERE status='completed' AND created_at >= now() - interval '7 days'
  GROUP BY seller_id
), top AS (
  SELECT seller_id FROM week ORDER BY n DESC, amt DESC
  LIMIT greatest(public.klb__bset('top_count',3)::int,0)
)
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'seller_id', s.id,
  'fast', coalesce(d.timed >= public.klb__bset('fast_min_deals',3) AND d.avg_min <= public.klb__bset('fast_minutes',15), false),
  'deals', coalesce(d.deals,0),
  'deals100', coalesce(d.deals >= public.klb__bset('deals_badge',100), false),
  'top', EXISTS(SELECT 1 FROM top t WHERE t.seller_id = s.id),
  'verified', EXISTS(SELECT 1 FROM public.klb_seller_verified v WHERE v.user_id = s.id)
)), '[]'::jsonb)
FROM (SELECT id FROM public.profiles WHERE role IN ('seller','admin')) s
LEFT JOIN done d ON d.seller_id = s.id
$$;
GRANT EXECUTE ON FUNCTION public.klb_seller_badges() TO anon, authenticated;

-- Топ продавцов недели (до 5) с рейтингом
CREATE OR REPLACE FUNCTION public.klb_top_sellers_week()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
SELECT coalesce(jsonb_agg(x ORDER BY (x->>'sales')::int DESC, (x->>'amount')::numeric DESC), '[]'::jsonb) FROM (
  SELECT jsonb_build_object(
    'seller_id', w.seller_id, 'username', p.username,
    'sales', w.n, 'amount', w.amt,
    'rating', coalesce((SELECT round(avg(rating)::numeric,2) FROM public.marketplace_reviews r WHERE r.seller_id=w.seller_id),0),
    'reviews', (SELECT count(*) FROM public.marketplace_reviews r WHERE r.seller_id=w.seller_id),
    'verified', EXISTS(SELECT 1 FROM public.klb_seller_verified v WHERE v.user_id=w.seller_id)
  ) AS x
  FROM (SELECT seller_id, count(*) n, sum(gross_amount) amt FROM public.marketplace_orders
        WHERE status='completed' AND created_at >= now() - interval '7 days' GROUP BY seller_id
        ORDER BY count(*) DESC, sum(gross_amount) DESC LIMIT 5) w
  JOIN public.profiles p ON p.id = w.seller_id
) q
$$;
GRANT EXECUTE ON FUNCTION public.klb_top_sellers_week() TO anon, authenticated;

-- Лента последних покупок: только реальные заказы, имя покупателя скрыто маской
CREATE OR REPLACE FUNCTION public.klb_recent_purchases()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'buyer', CASE WHEN length(p.username) >= 2
                THEN left(p.username,1) || '***' || right(p.username,1)
                ELSE '***' END,
  'title', left(o.listing_title, 48),
  'amount', o.gross_amount,
  'at', o.created_at
) ORDER BY o.created_at DESC), '[]'::jsonb)
FROM (SELECT * FROM public.marketplace_orders
      ORDER BY created_at DESC
      LIMIT greatest(public.klb__bset('feed_limit',10)::int,1)) o
JOIN public.profiles p ON p.id = o.buyer_id
$$;
GRANT EXECUTE ON FUNCTION public.klb_recent_purchases() TO anon, authenticated;

-- Счётчики: на сайте / продавцов в сети (только вошедшие пользователи)
CREATE OR REPLACE FUNCTION public.klb_site_stats()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
WITH pr AS (
  SELECT u.user_id FROM public.klb_user_presence u
  WHERE u.last_seen_at >= now() - make_interval(mins => greatest(public.klb__bset('online_minutes',2)::int,1))
)
SELECT jsonb_build_object(
  'online', (SELECT count(*) FROM pr),
  'sellers_online', (SELECT count(*) FROM pr JOIN public.profiles p ON p.id=pr.user_id WHERE p.role IN ('seller','admin')),
  'deals_total', (SELECT count(*) FROM public.marketplace_orders WHERE status='completed')
)
$$;
GRANT EXECUTE ON FUNCTION public.klb_site_stats() TO anon, authenticated;

-- Админ: список продавцов + отметка «Проверенный»
CREATE OR REPLACE FUNCTION public.klb_admin_verify_list()
RETURNS TABLE(user_id uuid, username text, role text, deals bigint, verified boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  RETURN QUERY
  SELECT p.id, p.username, p.role,
         (SELECT count(*) FROM public.marketplace_orders o WHERE o.seller_id=p.id AND o.status='completed'),
         EXISTS(SELECT 1 FROM public.klb_seller_verified v WHERE v.user_id=p.id)
  FROM public.profiles p WHERE p.role IN ('seller','admin')
  ORDER BY 5 DESC, 4 DESC, p.username;
END $$;
GRANT EXECUTE ON FUNCTION public.klb_admin_verify_list() TO authenticated;

CREATE OR REPLACE FUNCTION public.klb_admin_set_verified(p_user_id uuid, p_on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  IF p_on THEN
    INSERT INTO public.klb_seller_verified(user_id, verified_by) VALUES (p_user_id, auth.uid())
    ON CONFLICT (user_id) DO NOTHING;
  ELSE
    DELETE FROM public.klb_seller_verified WHERE user_id = p_user_id;
  END IF;
END $$;
GRANT EXECUTE ON FUNCTION public.klb_admin_set_verified(uuid,boolean) TO authenticated;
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
-- Исправление: в профиле рейтинг 0.0 при наличии отзывов.
-- Причина: после «очистки финансов» статистика профиля считала только записи новее даты сброса,
-- а отзывы и сделки — это репутация, её сбрасывать нельзя. Сброс остаётся только для финансов площадки.
CREATE OR REPLACE FUNCTION public.marketplace_public_profile_stats(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_purchases integer;
  v_sales integer;
  v_rating numeric(3,2);
  v_reviews integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;
  SELECT count(*)::integer INTO v_purchases
  FROM public.marketplace_orders WHERE buyer_id = p_user_id AND status = 'completed';
  SELECT count(*)::integer INTO v_sales
  FROM public.marketplace_orders WHERE seller_id = p_user_id AND status = 'completed';
  SELECT coalesce(round(avg(rating)::numeric, 2), 0), count(*)::integer
  INTO v_rating, v_reviews
  FROM public.marketplace_reviews WHERE seller_id = p_user_id;
  RETURN jsonb_build_object(
    'completed_purchases', v_purchases,
    'completed_sales', v_sales,
    'average_rating', v_rating,
    'reviews_count', v_reviews
  );
END;
$function$;
