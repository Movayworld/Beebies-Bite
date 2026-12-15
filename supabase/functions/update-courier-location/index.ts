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
    const authorization = request.headers.get("Authorization");
    if (!authorization) return json(401, { error: "Courier sign-in is required." });

    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json(401, { error: "Courier sign-in is required." });

    const db = createClient(url, service, { auth: { persistSession: false } });
    const { data: courier } = await db.from("couriers")
      .select("id")
      .eq("profile_id", user.id)
      .eq("is_active", true)
      .maybeSingle();
    if (!courier) return json(403, { error: "This account is not an active courier." });

    const body = await request.json();
    const assignmentId = String(body.assignmentId || "");
    const sharing = body.sharing !== false;
    const { data: assignment, error: assignmentError } = await db
      .from("delivery_assignments")
      .select("id,status")
      .eq("id", assignmentId)
      .eq("courier_id", courier.id)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) return json(404, { error: "Delivery assignment was not found." });

    if (!sharing) {
      const { error } = await db.from("delivery_assignments")
        .update({ location_sharing: false })
        .eq("id", assignment.id);
      if (error) throw error;
      return json(200, { sharing: false });
    }

    if (assignment.status !== "picked_up") {
      return json(409, { error: "Live sharing starts after you mark the order picked up." });
    }

    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return json(422, { error: "A valid courier location is required." });
    }

    const { error } = await db.from("delivery_assignments").update({
      live_latitude: latitude,
      live_longitude: longitude,
      location_updated_at: new Date().toISOString(),
      location_sharing: true,
    }).eq("id", assignment.id);
    if (error) throw error;
    return json(200, { sharing: true, updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Courier location update failed", error instanceof Error ? error.message : "unknown");
    return json(500, { error: "Courier location could not be updated." });
  }
});
