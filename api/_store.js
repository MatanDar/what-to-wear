import { put, get } from "@vercel/blob";
import { createHash } from "node:crypto";

const PATH = "push-subscriptions.json";
export const APP_ORIGIN = "https://matandar.github.io";

export function corsHeaders(request) {
  const origin = request.headers.get("origin") || "";
  const allowed = origin === APP_ORIGIN || origin === "";
  return {
    "Access-Control-Allow-Origin": allowed && origin ? origin : APP_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

export function endpointId(endpoint) {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 24);
}

export async function readSubscriptions() {
  try {
    const result = await get(PATH, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return {};
    const text = await new Response(result.stream).text();
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export async function writeSubscriptions(map) {
  const entries = Object.entries(map)
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
    .slice(0, 5);
  await put(PATH, JSON.stringify(Object.fromEntries(entries)), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}
