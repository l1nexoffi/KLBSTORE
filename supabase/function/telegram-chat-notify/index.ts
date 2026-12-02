import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Inlined from _shared/keys.ts so the function deploys from the dashboard editor too.
function keyFromEnvironmentMap(name: string): string | null {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed.default === "string" && parsed.default.length > 0) return parsed.default;
    const first = Object.values(parsed).find(
      (value) => typeof value === "string" && value.length > 0,
    );
    return typeof first === "string" ? first : null;
  } catch {
    return null;
  }
}

function getSupabaseSecretKey(): string {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || keyFromEnvironmentMap("SUPABASE_SECRET_KEYS");
  if (!key) throw new Error("Supabase secret/service-role key is not configured in Edge Function environment");
  return key;
}

function getSupabasePublishableKey(): string {
  const key = Deno.env.get("SUPABASE_ANON_KEY") || keyFromEnvironmentMap("SUPABASE_PUBLISHABLE_KEYS");
  if (!key) throw new Error("Supabase publishable/anon key is not configured in Edge Function environment");
  return key;
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});
const siteBase = (value: string) => value.endsWith("/") ? value : `${value}/`;

// Telegram-уведомление о новом сообщении в чате заказа.
// Вызывается сайтом сразу после отправки сообщения (покупателем, продавцом или администрацией).
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = getSupabasePublishableKey();
    const service = getSupabaseSecretKey();
    const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
    const siteUrl = Deno.env.get("SITE_URL");
    if (!url || !token || !siteUrl) return json({ error: "Set TELEGRAM_BOT_TOKEN and SITE_URL in Edge Function Secrets" }, 503);

    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);
    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) return json({ error: "Invalid session" }, 401);
    const me = authData.user.id;

    const body = await req.json();
    const messageId = String(body?.message_id || "");
    if (!messageId) return json({ error: "Missing message_id" }, 400);

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: message, error: messageError } = await admin.from("marketplace_messages")
      .select("id,chat_id,sender_id,body,created_at").eq("id", messageId).single();
    if (messageError) throw messageError;
    // Уведомление может запросить только автор сообщения.
    if (message.sender_id !== me) return json({ error: "Message does not belong to the current user" }, 403);

    const { data: chat, error: chatError } = await admin.from("marketplace_chats")
      .select("id,order_id,buyer_id,seller_id").eq("id", message.chat_id).single();
    if (chatError) throw chatError;
    const isParticipant = me === chat.buyer_id || me === chat.seller_id;
    const recipients = [chat.buyer_id, chat.seller_id].filter((id) => id !== me);

    // Защита от спама: если этот же человек уже писал в чат менее минуты назад,
    // собеседник уже получил уведомление.
    if (isParticipant) {
      const { data: previous } = await admin.from("marketplace_messages")
        .select("created_at").eq("chat_id", chat.id).eq("sender_id", me)
        .lt("created_at", message.created_at).order("created_at", { ascending: false }).limit(1);
      if (previous?.length && new Date(message.created_at).getTime() - new Date(previous[0].created_at).getTime() < 60_000) {
        return json({ sent: 0, reason: "throttled" });
      }
    }

    const [{ data: sender }, { data: order }, { data: accounts, error: accountsError }] = await Promise.all([
      admin.from("profiles").select("username").eq("id", me).maybeSingle(),
      admin.from("marketplace_orders").select("listing_title").eq("id", chat.order_id).maybeSingle(),
      admin.from("klb_telegram_accounts").select("user_id,telegram_chat_id,telegram_user_id").in("user_id", recipients),
    ]);
    if (accountsError) throw accountsError;

    const senderName = isParticipant ? (sender?.username ? `@${sender.username}` : "Собеседник") : "Администрация KLB STORE";
    const preview = String(message.body).replace(/\s+/g, " ").trim().slice(0, 300);
    const chatUrl = new URL(siteBase(siteUrl));
    chatUrl.searchParams.set("chat", chat.id);
    const text = [
      "💬 НОВОЕ СООБЩЕНИЕ KLB STORE",
      "",
      `📦 Заказ: ${order?.listing_title || "Заказ"}`,
      `👤 От: ${senderName}`,
      "",
      preview,
    ].join("\n");

    let sent = 0;
    for (const account of accounts || []) {
      const target = account.telegram_chat_id || account.telegram_user_id;
      if (!target) continue;
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: target,
          text,
          disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [[{ text: "Открыть чат", url: chatUrl.toString() }]] },
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result.ok) sent += 1;
      else console.error("Telegram chat message rejected", response.status, result.description || "unknown error");
    }
    return json({ sent, recipients: recipients.length });
  } catch (error) {
    console.error("telegram-chat-notify error", error);
    return json({ error: (error as { message?: string })?.message || String(error) }, 500);
  }
});
