(() => {
  const cfg = window.BEEBIES_SUPABASE_CONFIG || {};
  const token = new URLSearchParams(location.search).get("token");
  const $ = (id) => document.getElementById(id);
  const message = $("trackingMessage");
  if (!cfg.url || !cfg.anonKey || !window.supabase) {
    message.textContent = "Tracking is not configured on this website yet.";
    return;
  }
  if (!token) {
    message.textContent = "This tracking link is missing its secure order code.";
    return;
  }

  const client = supabase.createClient(cfg.url, cfg.anonKey);
  let map, courierMarker, destinationMarker, geoKey = "", timer;
  const statusLabels = {
    pending_payment: "Waiting for payment",
    paid: "Payment confirmed",
    new: "Order received",
    confirmed: "Order confirmed",
    received: "Order received",
    preparing: "Your food is being prepared",
    ready: "Your order is ready",
    ready_for_collection: "Your order is ready",
    out_for_delivery: "Out for delivery",
    delivered: "Delivered",
    cancelled: "Order cancelled",
  };
  const haversineKm = (a, b) => {
    const rad = (value) => value * Math.PI / 180;
    const dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  };
  async function loadMapKey() {
    const { data } = await client.from("site_settings").select("value").eq("key", "geoapify").maybeSingle();
    geoKey = data?.value?.public_key || "";
  }
  function renderMap(data) {
    if (!geoKey || !window.maplibregl || !data.destination) return;
    const destination = [data.destination.longitude, data.destination.latitude];
    const courier = data.courier ? [data.courier.longitude, data.courier.latitude] : null;
    const center = courier || destination;
    if (!map) {
      map = new maplibregl.Map({
        container: "trackingMap",
        style: "https://maps.geoapify.com/v1/styles/osm-carto/style.json?apiKey=" + encodeURIComponent(geoKey),
        center,
        zoom: 13,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.on("load", () => renderMap(data));
    }
    if (!map.loaded()) return;
    if (!destinationMarker) destinationMarker = new maplibregl.Marker({ color: "#790b1a" }).setLngLat(destination).setPopup(new maplibregl.Popup().setText("Delivery address")).addTo(map);
    else destinationMarker.setLngLat(destination);
    if (courier) {
      if (!courierMarker) courierMarker = new maplibregl.Marker({ color: "#f5b800" }).setLngLat(courier).setPopup(new maplibregl.Popup().setText("Your courier")).addTo(map);
      else courierMarker.setLngLat(courier);
      map.easeTo({ center: courier, duration: 700 });
    } else {
      if (courierMarker) { courierMarker.remove(); courierMarker = null; }
      map.easeTo({ center: destination, duration: 700 });
    }
  }
  async function refresh() {
    try {
      const { data, error } = await client.functions.invoke("track-delivery", { body: { token } });
      if (error) throw new Error(data?.error || error.message);
      $("orderReference").textContent = "Order #" + (data.reference || "—");
      $("orderStatus").textContent = statusLabels[data.orderStatus] || data.orderStatus || "Order update pending";
      $("deliveryAddress").textContent = data.deliveryAddress || "Delivery address saved";
      if (data.courier) {
        const km = data.destination ? haversineKm(data.courier, data.destination) : null;
        $("courierStatus").textContent = km !== null && km < 0.6 ? "Your courier is nearby" : "Your courier is on the way";
        $("distanceText").textContent = km === null ? "" : `About ${km.toFixed(1)} km from your delivery address`;
        $("lastUpdated").textContent = data.courier.updatedAt ? "Location updated " + new Date(data.courier.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
        message.textContent = "We’ll refresh this map automatically while your delivery is on the way.";
      } else if (data.orderStatus === "delivered") {
        $("courierStatus").textContent = "Your order has been delivered.";
        $("distanceText").textContent = "";
        $("lastUpdated").textContent = "";
        message.textContent = "Thanks for ordering with Beebies Bites.";
      } else {
        $("courierStatus").textContent = data.sharing ? "The courier location has not updated recently. It will show again when their connection resumes." : "Live location will appear when the courier starts sharing.";
        $("distanceText").textContent = "";
        $("lastUpdated").textContent = "";
        message.textContent = "Your order status will update as it moves through the kitchen and delivery.";
      }
      renderMap(data);
    } catch (error) {
      message.textContent = error.message || "We could not load this tracking link.";
    }
  }
  $("retryTracking").addEventListener("click", refresh);
  loadMapKey().then(refresh);
  timer = setInterval(refresh, 10000);
  window.addEventListener("pagehide", () => clearInterval(timer), { once: true });
})();
