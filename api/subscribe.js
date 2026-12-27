import { corsHeaders, endpointId, readSubscriptions, writeSubscriptions } from "./_store.js";

function json(request, body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(request) },
  });
}

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json(request, { ok: false, error: "bad json" }, 400);
  }

  const sub = body && body.subscription;
  if (body && body.action === "unsubscribe" && sub && typeof sub.endpoint === "string") {
    const map = await readSubscriptions();
    delete map[endpointId(sub.endpoint)];
    await writeSubscriptions(map);
    return json(request, { ok: true });
  }
  const lat = Number(body && body.lat);
  const lon = Number(body && body.lon);
  if (
    !sub || typeof sub.endpoint !== "string" || !sub.endpoint.startsWith("https://") ||
    !sub.keys || typeof sub.keys.p256dh !== "string" || typeof sub.keys.auth !== "string" ||
    sub.keys.p256dh.length < 20 || sub.keys.auth.length < 8 ||
    !Number.isFinite(lat) || lat < -90 || lat > 90 ||
    !Number.isFinite(lon) || lon < -180 || lon > 180
  ) {
    return json(request, { ok: false, error: "bad subscription" }, 400);
  }

  const place = typeof body.place === "string" ? body.place.slice(0, 80) : "";
  const timezone = typeof body.timezone === "string" && /^[A-Za-z_]+\/[A-Za-z_]+$/.test(body.timezone)
    ? body.timezone
    : "Asia/Jerusalem";

  const map = await readSubscriptions();
  map[endpointId(sub.endpoint)] = {
    subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
    lat: Math.round(lat * 1000) / 1000,
    lon: Math.round(lon * 1000) / 1000,
    place,
    timezone,
    updatedAt: Date.now(),
  };
  await writeSubscriptions(map);
  return json(request, { ok: true });
}
