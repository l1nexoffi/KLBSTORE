-- KLB STORE update: chat notifications, presence, report deal review and admin completion
BEGIN;

CREATE TABLE IF NOT EXISTS public.marketplace_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notification_type text NOT NULL DEFAULT 'chat_message',
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  chat_id uuid REFERENCES public.marketplace_chats(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.marketplace_orders(id) ON DELETE CASCADE,
  message_id uuid REFERENCES public.marketplace_messages(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX IF NOT EXISTS marketplace_notifications_user_unread_idx
  ON public.marketplace_notifications(user_id, created_at DESC) WHERE read_at IS NULL;
ALTER TABLE public.marketplace_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS klb_notifications_read_own ON public.marketplace_notifications;
CREATE POLICY klb_notifications_read_own ON public.marketplace_notifications
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS klb_notifications_update_own ON public.marketplace_notifications;
CREATE POLICY klb_notifications_update_own ON public.marketplace_notifications
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
GRANT SELECT ON public.marketplace_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.marketplace_notifications TO authenticated;

CREATE OR REPLACE FUNCTION public.klb_notify_marketplace_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_chat public.marketplace_chats%ROWTYPE; v_recipient uuid; v_sender text;
BEGIN
  SELECT * INTO v_chat FROM public.marketplace_chats WHERE id=NEW.chat_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF NEW.sender_id = v_chat.buyer_id THEN v_recipient := v_chat.seller_id;
  ELSIF NEW.sender_id = v_chat.seller_id THEN v_recipient := v_chat.buyer_id;
  ELSE RETURN NEW; END IF;
  SELECT username INTO v_sender FROM public.profiles WHERE id=NEW.sender_id;
  INSERT INTO public.marketplace_notifications(user_id,notification_type,title,body,chat_id,order_id,message_id)
  VALUES(v_recipient,'chat_message','Новое сообщение от '||coalesce(v_sender,'пользователя'),
    left(NEW.body,180),NEW.chat_id,v_chat.order_id,NEW.id);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS klb_marketplace_message_notification ON public.marketplace_messages;
CREATE TRIGGER klb_marketplace_message_notification
AFTER INSERT ON public.marketplace_messages
FOR EACH ROW EXECUTE FUNCTION public.klb_notify_marketplace_message();

-- Presence is deliberately limited to seller/admin profiles in the public UI.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
CREATE OR REPLACE FUNCTION public.klb_update_my_presence()
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_seen timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  UPDATE public.profiles SET last_seen_at=v_seen WHERE id=auth.uid();
  RETURN v_seen;
END $$;
REVOKE ALL ON FUNCTION public.klb_update_my_presence() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.klb_update_my_presence() TO authenticated;

-- Admin/moderator can finalize seller-completed order after reviewing chat evidence.
-- The same escrow accounting as buyer confirmation is performed atomically.
CREATE TABLE IF NOT EXISTS public.marketplace_order_admin_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.marketplace_order_admin_actions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS klb_order_admin_actions_read ON public.marketplace_order_admin_actions;
CREATE POLICY klb_order_admin_actions_read ON public.marketplace_order_admin_actions
  FOR SELECT TO authenticated USING (public.is_admin());
GRANT SELECT ON public.marketplace_order_admin_actions TO authenticated;

CREATE OR REPLACE FUNCTION public.klb_admin_confirm_marketplace_order(p_order_id uuid,p_note text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_order public.marketplace_orders%ROWTYPE; v_actor uuid:=auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Moderator only'; END IF;
  SELECT * INTO v_order FROM public.marketplace_orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order unavailable'; END IF;
  IF v_order.status <> 'seller_completed' THEN
    RAISE EXCEPTION 'Only seller-completed orders can be admin-confirmed';
  END IF;
  UPDATE public.wallets SET escrow=escrow-v_order.gross_amount,updated_at=now()
    WHERE user_id=v_order.buyer_id AND escrow>=v_order.gross_amount;
  IF NOT FOUND THEN RAISE EXCEPTION 'Escrow balance mismatch'; END IF;
  UPDATE public.wallets SET available=available+v_order.seller_net,updated_at=now()
    WHERE user_id=v_order.seller_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Seller wallet not found'; END IF;
  INSERT INTO public.wallet_ledger(user_id,operation,amount,reference_id,note)
  VALUES
   (v_order.seller_id,'sale',v_order.gross_amount,v_order.id,'Продажа: сумма до комиссии (подтверждено администрацией)'),
   (v_order.seller_id,'commission',-v_order.commission_amount,v_order.id,'Комиссия KLB STORE — 5%');
  INSERT INTO public.platform_commissions(order_id,seller_id,gross_amount,commission_rate,commission_amount)
  VALUES(v_order.id,v_order.seller_id,v_order.gross_amount,v_order.commission_rate,v_order.commission_amount)
  ON CONFLICT(order_id) DO NOTHING;
  UPDATE public.marketplace_orders SET status='completed',buyer_confirmed_at=now(),updated_at=now()
    WHERE id=p_order_id;
  INSERT INTO public.marketplace_order_admin_actions(order_id,admin_id,action,note)
  VALUES(p_order_id,v_actor,'admin_confirm',left(coalesce(p_note,''),1000));
  RETURN jsonb_build_object('order_id',p_order_id,'status','completed','seller_net',v_order.seller_net);
END $$;
REVOKE ALL ON FUNCTION public.klb_admin_confirm_marketplace_order(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.klb_admin_confirm_marketplace_order(uuid,text) TO authenticated;

COMMIT;

SELECT 'notifications' AS feature, count(*) AS rows FROM public.marketplace_notifications;
