import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
const htmlEscape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]!));

async function providerKey(db: ReturnType<typeof createClient>, provider: string) {
  const envKey = Deno.env.get(provider.toUpperCase() + "_API_KEY");
  if (envKey) return envKey;
  const { data: secret, error } = await db.from("integration_secrets")
    .select("ciphertext,nonce,auth_tag")
    .eq("provider", provider)
    .maybeSingle();
  if (error) throw error;
  const master = Deno.env.get("INTEGRATION_ENCRYPTION_KEY");
  if (!secret || !master) return null;
  const bytes = (value: string) =>
    Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "raw", bytes(master), { name: "AES-GCM" }, false, ["decrypt"],
  );
  const cipher = new Uint8Array([
    ...bytes(secret.ciphertext),
    ...bytes(secret.auth_tag),
  ]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(secret.nonce) }, key, cipher,
  );
  return new TextDecoder().decode(plain);
}

async function notify(db: ReturnType<typeof createClient>, args: {
  event: string;
  orderId: string;
  recipientPhone: string | null;
  recipientEmail: string | null;
  customerName: string;
  orderNumber: string;
  orderTotal: string;
  trackingUrl?: string;
  reviewUrl?: string;
}) {
  const { data: templates, error } = await db.from("notification_templates")
    .select("channel,subject,body")
    .eq("template_key", args.event)
    .eq("is_enabled", true);
  if (error) throw error;

  const variables: Record<string, string> = {
    customer_name: args.customerName || "there",
    order_number: args.orderNumber,
    order_total: args.orderTotal,
    restaurant_name: "Beebies Bites",
    tracking_url: args.trackingUrl || "",
    review_url: args.reviewUrl || "",
  };
  const fill = (text: string, html: boolean) =>
    text.replace(/{{([a-z_]+)}}/g, (_, key) => {
      const value = variables[key] || "";
      return html ? htmlEscape(value) : value;
    });

  const isAdmin = args.event.endsWith("_admin");
  const { data: adminRows } = isAdmin
    ? await db.from("admin_notification_recipients")
      .select("phone,email,events")
      .eq("is_active", true)
    : { data: [] };

  for (const template of templates || []) {
    const eventKey = args.event.includes("delivered") || args.event.includes("delivery_completed") ? "delivery_completed" : "new_order";
    const recipients = isAdmin
      ? (adminRows || []).filter((row) => row.events?.[eventKey])
        .map((row) => template.channel === "sms" ? row.phone : row.email)
        .filter(Boolean)
      : template.channel === "sms"
      ? args.recipientPhone ? [args.recipientPhone] : []
      : args.recipientEmail ? [args.recipientEmail] : [];

    for (const recipient of [...new Set(recipients)]) {
      const provider = template.channel === "sms" ? "sailup" : "resend";
      const idempotency = `${template.channel}:${args.event}:${args.orderId}:${recipient}`;
      const existing = await db.from("notification_logs")
        .select("id,status")
        .eq("idempotency_key", idempotency)
        .maybeSingle();
      if (existing.data && existing.data.status !== "failed") continue;

      let logId = existing.data?.id;
      if (logId) {
        await db.from("notification_logs")
          .update({ status: "queued", error: null })
          .eq("id", logId);
      } else {
        const inserted = await db.from("notification_logs").insert({
          channel: template.channel,
          recipient,
          purpose: args.event,
          order_id: args.orderId,
          provider,
          idempotency_key: idempotency,
          status: "queued",
        }).select("id").single();
        if (inserted.error) continue;
        logId = inserted.data.id;
      }

      try {
        const apiKey = await providerKey(db, provider);
        if (!apiKey) throw new Error(provider + " API key is not configured.");
        const { data: integration } = await db.from("integration_settings")
          .select("public_settings")
          .eq("provider", provider)
          .maybeSingle();
        let response: Response;
        if (template.channel === "sms") {
          const sender = Deno.env.get("SAILUP_SENDER_ID") || integration?.public_settings?.sender_id;
          if (!sender) throw new Error("Approved Sailup sender ID is not configured.");
          response = await fetch("https://api.sailup.io/v1/sms/", {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({ from: sender, to: [recipient], body: fill(template.body, false) }),
          });
        } else {
          const senderEmail = integration?.public_settings?.sender_email;
          const from = Deno.env.get("RESEND_FROM_EMAIL") || (senderEmail
            ? `${integration?.public_settings?.sender_name || "Beebies Bites"} <${senderEmail}>`
            : "");
          if (!from) throw new Error("Verified Resend sender email is not configured.");
          response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
              "Idempotency-Key": idempotency,
            },
            body: JSON.stringify({
              from,
              to: [recipient],
              subject: fill(template.subject || "Beebies Bites update", false),
              html: fill(template.body, true),
            }),
          });
        }
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || provider + " rejected the message.");
        await db.from("notification_logs").update({
          status: template.channel === "sms" ? payload.messages?.[0]?.status || "queued" : "sent",
          provider_message_id: payload.id || payload.messages?.[0]?.id || null,
        }).eq("id", logId!);
      } catch (sendError) {
        await db.from("notification_logs").update({
          status: "failed",
          error: sendError instanceof Error ? sendError.message : "Message delivery failed.",
        }).eq("id", logId!);
      }
    }
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) return json(401, { error: "Sign in required." });
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json(401, { error: "Sign in required." });

    const db = createClient(url, service, { auth: { persistSession: false } });
    const { assignmentId, status } = await request.json();
    const { data: next, error } = await db.rpc("courier_update_delivery", {
      p_assignment_id: assignmentId,
      p_user_id: user.id,
      p_status: status,
    });
    if (error) return json(403, { error: error.message });

    const { data: assignment, error: assignmentError } = await db
      .from("delivery_assignments")
      .select("order_id,tracking_token")
      .eq("id", assignmentId)
      .single();
    if (assignmentError) throw assignmentError;
    if (status === "delivered") {
      await db.from("delivery_assignments")
        .update({ location_sharing: false })
        .eq("id", assignmentId);
    }

    const { data: order, error: orderError } = await db.from("orders")
      .select("reference,customer_name,customer_phone,customer_email,total_pesewas")
      .eq("id", assignment.order_id)
      .single();
    if (orderError) throw orderError;

    const site = (Deno.env.get("PUBLIC_SITE_URL") ||
      "https://beebies-bite.giddelessel.workers.dev").replace(/\/$/, "");
    const common = {
      orderId: assignment.order_id,
      recipientPhone: order.customer_phone,
      recipientEmail: order.customer_email,
      customerName: order.customer_name,
      orderNumber: order.reference,
      orderTotal: "GH₵" + (order.total_pesewas / 100).toFixed(2),
      trackingUrl: `${site}/track.html?token=${encodeURIComponent(assignment.tracking_token)}`,
    };

    if (status === "picked_up") {
      await notify(db, { ...common, event: "courier_live_tracking" });
    } else if (status === "delivered") {
      await Promise.allSettled([
        notify(db, {
          ...common,
          event: "order_delivered",
          reviewUrl: `${site}/?review=${encodeURIComponent(order.reference)}#review`,
        }),
        notify(db, { ...common, event: "delivery_completed_admin" }),
      ]);
    }

    return json(200, { status: next });
  } catch (error) {
    console.error("Courier update failed", error instanceof Error ? error.message : "unknown");
    return json(400, { error: "Delivery progress could not be saved." });
  }
});
