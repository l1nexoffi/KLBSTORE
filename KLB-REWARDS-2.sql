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
