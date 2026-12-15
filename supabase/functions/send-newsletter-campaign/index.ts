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
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]!));

async function getResendKey(db: ReturnType<typeof createClient>) {
  const envKey = Deno.env.get("RESEND_API_KEY");
  if (envKey) return envKey;
  const { data: secret, error } = await db.from("integration_secrets")
    .select("ciphertext,nonce,auth_tag")
    .eq("provider", "resend")
    .maybeSingle();
  if (error) throw error;
  const master = Deno.env.get("INTEGRATION_ENCRYPTION_KEY");
  if (!secret || !master) return null;
  const bytes = (value: string) =>
    Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(master),
    { name: "AES-GCM" },
    false,
    ["decrypt"],
  );
  const ciphertext = new Uint8Array([
    ...bytes(secret.ciphertext),
    ...bytes(secret.auth_tag),
  ]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(secret.nonce) },
    key,
    ciphertext,
  );
  return new TextDecoder().decode(plain);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) return json(401, { error: "Sign in as an administrator." });

    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const session = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user } } = await session.auth.getUser();
    if (!user) return json(401, { error: "Sign in as an administrator." });

    const db = createClient(url, service, { auth: { persistSession: false } });
    const { data: profile } = await db.from("profiles")
      .select("role,is_active")
      .eq("id", user.id)
      .maybeSingle();
    if (!profile?.is_active || !["owner", "admin"].includes(profile.role)) {
      return json(403, { error: "Only an owner or administrator can send a newsletter." });
    }

    const body = await request.json();
    const subject = String(body.subject || "").trim();
    const message = String(body.message || "").trim();
    if (!subject || subject.length > 180 || !message || message.length > 5000) {
      return json(400, { error: "Enter a subject and message under 5,000 characters." });
    }

    const subscribers: { id: string; email: string; unsubscribe_token: string }[] = [];
    for (let start = 0; start < 5000; start += 1000) {
      const { data: page, error } = await db.from("newsletter_subscribers")
        .select("id,email,unsubscribe_token")
        .eq("status", "subscribed")
        .order("id")
        .range(start, start + 999);
      if (error) throw error;
      subscribers.push(...(page || []));
      if ((page || []).length < 1000) break;
    }
    if (!subscribers.length) {
      return json(200, { sent: 0, failed: 0, message: "There are no active subscribers yet." });
    }

    const apiKey = await getResendKey(db);
    if (!apiKey) return json(503, { error: "Resend API key is not configured." });
    const { data: integration } = await db.from("integration_settings")
      .select("public_settings")
      .eq("provider", "resend")
      .maybeSingle();
    const senderEmail = integration?.public_settings?.sender_email;
    const from = Deno.env.get("RESEND_FROM_EMAIL") || (senderEmail
      ? `${integration?.public_settings?.sender_name || "Beebies Bites"} <${senderEmail}>`
      : "");
    if (!from) return json(503, { error: "Verified Resend sender email is not configured." });

    const campaignId = crypto.randomUUID();
    const site = Deno.env.get("PUBLIC_SITE_URL") ||
      "https://beebies-bite.giddelessel.workers.dev";
    const html =
      `<div style="max-width:620px;margin:auto;padding:28px;background:#fff5e3;color:#5d0b17;font:16px/1.6 Arial,sans-serif"><img src="${site}/assets/beebies-logo-burgundy.png" alt="Beebies Bites" width="150"><h1 style="font-family:Georgia,serif">${escapeHtml(subject)}</h1><div>${escapeHtml(message).replace(/\r?\n/g, "<br>")}</div><hr style="border:0;border-top:1px solid #dfbf8b;margin:26px 0"><p style="font-size:12px">You receive this because you subscribed to Beebies Bites updates. <a href="{{unsubscribe}}" style="color:#780b19">Unsubscribe</a></p></div>`;

    let sent = 0;
    let failed = 0;
    for (let offset = 0; offset < subscribers.length; offset += 10) {
      const batch = subscribers.slice(offset, offset + 10);
      const results = await Promise.all(batch.map(async (subscriber) => {
        const unsubscribe =
          `${url}/functions/v1/unsubscribe-newsletter?token=${encodeURIComponent(subscriber.unsubscribe_token)}`;
        const idempotencyKey = `newsletter:${campaignId}:${subscriber.id}`;
        const log = await db.from("notification_logs").insert({
          channel: "email",
          recipient: subscriber.email,
          purpose: `newsletter_campaign:${campaignId}`,
          provider: "resend",
          idempotency_key: idempotencyKey,
          status: "queued",
        }).select("id").single();

        if (log.error) {
          if (log.error.code === "23505") return "sent";
          return "failed";
        }

        try {
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              from,
              to: [subscriber.email],
              subject,
              html: html.replace("{{unsubscribe}}", unsubscribe),
            }),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(payload.message || "Resend rejected the email.");
          await db.from("notification_logs").update({
            status: "sent",
            provider_message_id: payload.id || null,
          }).eq("id", log.data.id);
          return "sent";
        } catch (error) {
          const reason = error instanceof Error ? error.message : "Email delivery failed.";
          await db.from("notification_logs").update({ status: "failed", error: reason })
            .eq("id", log.data.id);
          return "failed";
        }
      }));
      sent += results.filter((result) => result === "sent").length;
      failed += results.filter((result) => result === "failed").length;
    }

    return json(200, {
      sent,
      failed,
      message: `Campaign finished: ${sent} email(s) accepted${failed ? `, ${failed} failed` : ""}.`,
    });
  } catch (error) {
    console.error("Newsletter campaign failed", error instanceof Error ? error.message : "unknown");
    return json(500, { error: "The newsletter could not be sent." });
  }
});
