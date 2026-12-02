-- =====================================================================
-- KLB STORE: уведомления о сообщениях в чате, статус «В сети»,
-- просмотр сделки из жалобы и принудительное подтверждение сделки.
-- Запустить один раз в Supabase SQL Editor (можно перезапускать).
-- Ничего не удаляет: аккаунты, заказы, сообщения и кошельки не затрагиваются.
-- Требует: marketplace-escrow-chat.sql, marketplace-trust-safety.sql,
-- klb-account-staff-telegram.sql (уже установлены).
-- =====================================================================

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.marketplace_orders') IS NULL
     OR to_regclass('public.marketplace_chats') IS NULL
     OR to_regclass('public.marketplace_messages') IS NULL
     OR to_regclass('public.klb_moderator_presence') IS NULL
     OR to_regclass('public.klb_moderator_activity') IS NULL THEN
    RAISE EXCEPTION 'Сначала установи marketplace-escrow-chat.sql, marketplace-trust-safety.sql и klb-account-staff-telegram.sql';
  END IF;
END;
$preflight$;

-- ---------------------------------------------------------------------
-- 1. Присутствие пользователей («В сети» / «Не в сети»)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.klb_user_presence (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.klb_user_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_user_presence FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.klb_heartbeat()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  INSERT INTO public.klb_user_presence(user_id, last_seen_at)
  VALUES (auth.uid(), now())
  ON CONFLICT (user_id) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at;
END;
$function$;

-- Онлайн = был активен последние 2 минуты. Учитывается и вход в админ-панель.
CREATE OR REPLACE FUNCTION public.klb_user_presence(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE v_last timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT greatest(
    (SELECT last_seen_at FROM public.klb_user_presence WHERE user_id = p_user_id),
    (SELECT last_seen_at FROM public.klb_moderator_presence WHERE user_id = p_user_id)
  ) INTO v_last;
  IF p_user_id = auth.uid() THEN
    RETURN jsonb_build_object('online', true, 'last_seen_at', now());
  END IF;
  RETURN jsonb_build_object(
    'online', coalesce(v_last > now() - interval '2 minutes', false),
    'last_seen_at', v_last
  );
END;
$function$;

-- ---------------------------------------------------------------------
-- 2. Непрочитанные сообщения (бейдж и всплывающее уведомление на сайте)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.klb_chat_reads (
  chat_id uuid NOT NULL REFERENCES public.marketplace_chats(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, user_id)
);
ALTER TABLE public.klb_chat_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.klb_chat_reads FROM anon, authenticated;

-- Уже существующие переписки считаются прочитанными, чтобы не показывать «лавину» уведомлений.
INSERT INTO public.klb_chat_reads(chat_id, user_id, last_read_at)
SELECT c.id, c.buyer_id, now() FROM public.marketplace_chats c
UNION
SELECT c.id, c.seller_id, now() FROM public.marketplace_chats c
ON CONFLICT (chat_id, user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.klb_mark_chat_read(p_chat_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.marketplace_chats c
    WHERE c.id = p_chat_id AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())
  ) THEN RETURN; END IF;
  INSERT INTO public.klb_chat_reads(chat_id, user_id, last_read_at)
  VALUES (p_chat_id, auth.uid(), now())
  ON CONFLICT (chat_id, user_id) DO UPDATE SET last_read_at = EXCLUDED.last_read_at;
END;
$function$;

CREATE OR REPLACE FUNCTION public.klb_unread_chats()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE v_me uuid := auth.uid(); v_result jsonb;
BEGIN
  IF v_me IS NULL THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(row_data ORDER BY last_at DESC), '[]'::jsonb) INTO v_result
  FROM (
    SELECT
      max(m.created_at) AS last_at,
      jsonb_build_object(
        'chat_id', c.id,
        'unread', count(*),
        'from_username', coalesce(
          (SELECT p.username FROM public.profiles p
           WHERE p.id = (array_agg(m.sender_id ORDER BY m.created_at DESC))[1]),
          'Администрация'),
        'last_body', (array_agg(m.body ORDER BY m.created_at DESC))[1],
        'last_at', max(m.created_at)
      ) AS row_data
    FROM public.marketplace_chats c
    LEFT JOIN public.klb_chat_reads r ON r.chat_id = c.id AND r.user_id = v_me
    JOIN public.marketplace_messages m
      ON m.chat_id = c.id
     AND m.sender_id <> v_me
     AND m.created_at > coalesce(r.last_read_at, c.created_at)
    WHERE c.buyer_id = v_me OR c.seller_id = v_me
    GROUP BY c.id
  ) q;
  RETURN v_result;
END;
$function$;

-- ---------------------------------------------------------------------
-- 3. Жалобы: просмотр сделки и переписки
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.klb_staff_deal_details(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_order public.marketplace_orders%ROWTYPE;
  v_chat public.marketplace_chats%ROWTYPE;
  v_buyer text; v_seller text;
  v_messages jsonb;
  v_dispute text;
BEGIN
  IF NOT public.is_staff() THEN RAISE EXCEPTION 'Moderator only'; END IF;
  SELECT * INTO v_order FROM public.marketplace_orders WHERE id = p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order unavailable'; END IF;
  SELECT * INTO v_chat FROM public.marketplace_chats WHERE order_id = p_order_id;
  SELECT username INTO v_buyer FROM public.profiles WHERE id = v_order.buyer_id;
  SELECT username INTO v_seller FROM public.profiles WHERE id = v_order.seller_id;
  SELECT status INTO v_dispute FROM public.marketplace_disputes WHERE order_id = p_order_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'sender_id', m.sender_id,
      'sender', coalesce(p.username, 'Администрация'),
      'role', CASE WHEN m.sender_id = v_order.buyer_id THEN 'buyer'
                   WHEN m.sender_id = v_order.seller_id THEN 'seller' ELSE 'staff' END,
      'body', m.body, 'created_at', m.created_at
    ) ORDER BY m.created_at), '[]'::jsonb)
  INTO v_messages
  FROM public.marketplace_messages m
  LEFT JOIN public.profiles p ON p.id = m.sender_id
  WHERE m.chat_id = v_chat.id;
  RETURN jsonb_build_object(
    'order', to_jsonb(v_order),
    'chat_id', v_chat.id,
    'buyer', coalesce(v_buyer, 'Покупатель'),
    'seller', coalesce(v_seller, 'Продавец'),
    'dispute_status', v_dispute,
    'messages', v_messages
  );
END;
$function$;

-- Администратор подтверждает сделку за покупателя: эскроу уходит продавцу
-- (за вычетом 5%) ровно так же, как при подтверждении покупателем.
CREATE OR REPLACE FUNCTION public.klb_staff_force_complete_order(p_order_id uuid, p_note text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_order public.marketplace_orders%ROWTYPE;
  v_chat_id uuid;
  v_message_id uuid;
BEGIN
  IF NOT (public.is_admin() OR public.klb_is_moderator_level_two()) THEN
    RAISE EXCEPTION 'Moderator level 2 required';
  END IF;
  SELECT * INTO v_order FROM public.marketplace_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order unavailable'; END IF;
  IF v_order.status NOT IN ('paid', 'seller_completed') THEN
    RAISE EXCEPTION 'Order cannot be force-completed';
  END IF;

  UPDATE public.wallets
  SET escrow = escrow - v_order.gross_amount, updated_at = now()
  WHERE user_id = v_order.buyer_id AND escrow >= v_order.gross_amount;
  IF NOT FOUND THEN RAISE EXCEPTION 'Escrow balance mismatch'; END IF;

  INSERT INTO public.wallets(user_id) VALUES (v_order.seller_id) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.wallets
  SET available = available + v_order.seller_net, updated_at = now()
  WHERE user_id = v_order.seller_id;

  INSERT INTO public.wallet_ledger(user_id, operation, amount, reference_id, note)
  VALUES
    (v_order.seller_id, 'sale', v_order.gross_amount, v_order.id, 'Продажа: сумма до комиссии сервиса'),
    (v_order.seller_id, 'commission', -v_order.commission_amount, v_order.id, 'Комиссия KLB STORE — 5%');

  INSERT INTO public.platform_commissions(order_id, seller_id, gross_amount, commission_rate, commission_amount)
  VALUES (v_order.id, v_order.seller_id, v_order.gross_amount, v_order.commission_rate, v_order.commission_amount);

  UPDATE public.marketplace_orders
  SET status = 'completed',
      seller_completed_at = coalesce(seller_completed_at, now()),
      buyer_confirmed_at = now(),
      updated_at = now()
  WHERE id = p_order_id;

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

-- Подпись для нового действия в журнале модераторов.
CREATE OR REPLACE FUNCTION public.klb_moderator_activity_feed()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.klb_is_owner() THEN RAISE EXCEPTION 'Owner only'; END IF;
  SELECT coalesce(jsonb_agg(q.row_data ORDER BY q.created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      a.created_at,
      jsonb_build_object(
        'id', a.id,
        'moderator_id', a.moderator_id,
        'moderator', p.username,
        'action', a.action,
        'action_label', CASE a.action
          WHEN 'report_block' THEN 'Заблокировал пользователя'
          WHEN 'report_remove_seller' THEN 'Запретил торговлю'
          WHEN 'report_reject' THEN 'Отклонил жалобу'
          WHEN 'dispute_approved' THEN 'Одобрил спор и возврат'
          WHEN 'dispute_rejected' THEN 'Отказал в споре'
          WHEN 'order_force_completed' THEN 'Подтвердил сделку за покупателя'
          WHEN 'moderator_revoked' THEN 'Снял права модератора'
          WHEN 'moderator_assigned_level_1' THEN 'Назначил модератора 1 уровня'
          WHEN 'moderator_assigned_level_2' THEN 'Назначил модератора 2 уровня'
          WHEN 'promo_created' THEN 'Создал промокод'
          WHEN 'promo_enabled' THEN 'Включил промокод'
          WHEN 'promo_disabled' THEN 'Отключил промокод'
          ELSE a.action END,
        'target', coalesce(t.username, a.target_id::text),
        'created_at', a.created_at
      ) AS row_data
    FROM public.klb_moderator_activity a
    JOIN public.profiles p ON p.id = a.moderator_id
    LEFT JOIN public.profiles t ON t.id = a.target_id
    ORDER BY a.created_at DESC
    LIMIT 100
  ) q;
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.klb_heartbeat() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.klb_user_presence(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.klb_mark_chat_read(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.klb_unread_chats() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.klb_staff_deal_details(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.klb_staff_force_complete_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.klb_heartbeat() TO authenticated;
GRANT EXECUTE ON FUNCTION public.klb_user_presence(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.klb_mark_chat_read(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.klb_unread_chats() TO authenticated;
GRANT EXECUTE ON FUNCTION public.klb_staff_deal_details(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.klb_staff_force_complete_order(uuid, text) TO authenticated;

COMMIT;

-- Проверка: должны вернуться 6 функций и 2 таблицы.
SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND proname IN (
  'klb_heartbeat','klb_user_presence','klb_mark_chat_read','klb_unread_chats',
  'klb_staff_deal_details','klb_staff_force_complete_order') ORDER BY 1;
