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
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    if (!body.consent) {
      return json(400, { error: "Please agree to receive email updates before subscribing." });
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json(400, { error: "Enter a valid email address." });
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) {
      return json(503, { error: "Newsletter sign-up is temporarily unavailable." });
    }

    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: existing, error: lookupError } = await db
      .from("newsletter_subscribers")
      .select("status")
      .eq("email", email)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing?.status === "subscribed") {
      return json(200, { subscribed: true, message: "You’re already subscribed to Beebies Bites updates." });
    }

    const token = crypto.randomUUID();
    const { error: saveError } = await db.from("newsletter_subscribers").upsert({
      email,
      consent_at: new Date().toISOString(),
      unsubscribe_token: token,
      status: "subscribed",
    }, { onConflict: "email" });
    if (saveError) throw saveError;

    const unsubscribeUrl =
      `${url}/functions/v1/unsubscribe-newsletter?token=${encodeURIComponent(token)}`;
    const { data: template, error: templateError } = await db
      .from("notification_templates")
      .select("subject,body")
      .eq("channel", "email")
      .eq("template_key", "newsletter_welcome")
      .eq("is_enabled", true)
      .maybeSingle();
    if (templateError) throw templateError;
    if (!template) {
      return json(200, {
        subscribed: true,
        message: "Your subscription is saved. The welcome email template is not configured yet.",
      });
    }

    const idempotencyKey = `newsletter_welcome:${token}`;
    const log = await db.from("notification_logs").insert({
      channel: "email",
      recipient: email,
      purpose: "newsletter_welcome",
      provider: "resend",
      idempotency_key: idempotencyKey,
      status: "queued",
    }).select("id").single();
    if (log.error) {
      if (log.error.code === "23505") {
        return json(200, { subscribed: true, message: "You’re subscribed to Beebies Bites updates." });
      }
      throw log.error;
    }

    try {
      const apiKey = await getResendKey(db);
      const { data: integration } = await db.from("integration_settings")
        .select("public_settings")
        .eq("provider", "resend")
        .maybeSingle();
      const senderEmail = integration?.public_settings?.sender_email;
      const from = Deno.env.get("RESEND_FROM_EMAIL") || (senderEmail
        ? `${integration?.public_settings?.sender_name || "Beebies Bites"} <${senderEmail}>`
        : "");
      if (!apiKey) throw new Error("Resend API key is not configured.");
      if (!from) throw new Error("Verified Resend sender email is not configured.");

      const replacements: Record<string, string> = {
        customer_name: "there",
        restaurant_name: "Beebies Bites",
        unsubscribe_url: unsubscribeUrl,
      };
      const fill = (text: string) => text.replace(/{{([a-z_]+)}}/g, (_, key) =>
        key === "unsubscribe_url"
          ? escapeHtml(replacements[key])
          : escapeHtml(replacements[key] || "")
      );

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: fill(template.subject || "Welcome to Beebies Bites"),
          html: fill(template.body),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Resend rejected the email.");

      await db.from("notification_logs").update({
        status: "sent",
        provider_message_id: payload.id || null,
      }).eq("id", log.data.id);
      return json(200, { subscribed: true, message: "You’re subscribed. Check your inbox for a welcome note." });
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message : "Email delivery failed.";
      await db.from("notification_logs").update({ status: "failed", error: message })
        .eq("id", log.data.id);
      console.error("Newsletter welcome email failed", message);
      return json(200, {
        subscribed: true,
        message: "Your subscription is saved, but the welcome email could not be sent yet.",
      });
    }
  } catch (error) {
    console.error("Newsletter sign-up failed", error instanceof Error ? error.message : "unknown");
    return json(500, { error: "We could not save your subscription. Please try again." });
  }
});
