import { corsHeaders, readSubscriptions } from "./_store.js";

export async function GET(request) {
  const map = await readSubscriptions();
  return new Response(JSON.stringify({
    ok: true,
    vapidConfigured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
    subscriptions: Object.keys(map).length,
  }), {
    headers: { "Content-Type": "application/json", ...corsHeaders(request) },
  });
}
