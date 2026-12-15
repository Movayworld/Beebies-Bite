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

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json(405, { error: "Method not allowed." });

  try {
    const { token } = await request.json();
    if (typeof token !== "string" || token.length < 30 || token.length > 80) {
      return json(404, { error: "This tracking link is not valid." });
    }

    const url = Deno.env.get("SUPABASE_URL");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !service) return json(503, { error: "Tracking is temporarily unavailable." });

    const db = createClient(url, service, { auth: { persistSession: false } });
    const { data, error } = await db.from("delivery_assignments")
      .select("status,tracking_token,live_latitude,live_longitude,location_updated_at,location_sharing,orders(reference,status,delivery_formatted_address,delivery_latitude,delivery_longitude)")
      .eq("tracking_token", token)
      .maybeSingle();
    if (error) throw error;
    if (!data || !data.orders) return json(404, { error: "This tracking link is not valid." });

    const updateTime = data.location_updated_at ? new Date(data.location_updated_at).getTime() : 0;
    const hasFreshLocation = Boolean(
      data.location_sharing && data.live_latitude != null && data.live_longitude != null &&
        updateTime > Date.now() - 120_000,
    );

    return json(200, {
      reference: data.orders.reference,
      orderStatus: data.orders.status,
      deliveryAddress: data.orders.delivery_formatted_address,
      destination: data.orders.delivery_latitude == null || data.orders.delivery_longitude == null
        ? null
        : { latitude: Number(data.orders.delivery_latitude), longitude: Number(data.orders.delivery_longitude) },
      courier: hasFreshLocation
        ? {
          latitude: Number(data.live_latitude),
          longitude: Number(data.live_longitude),
          updatedAt: data.location_updated_at,
        }
        : null,
      sharing: Boolean(data.location_sharing),
      courierStatus: data.status,
    });
  } catch (error) {
    console.error("Delivery tracking failed", error instanceof Error ? error.message : "unknown");
    return json(500, { error: "Live tracking could not be loaded." });
  }
});
