import webpush from "web-push";
import { readSubscriptions, writeSubscriptions } from "./_store.js";

const RAIN_CODES = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99];
const r = (n) => Math.round(n);

/* Clothing logic tuned for Matan: cold in winter, hot in summer.
   Mirrors recommend() in index.html. */
export function outfit(o) {
  const hot = o.feels >= 28 || (o.maxFeels >= 30 && o.laterMin >= 23);
  let title;
  if (hot) title = "גופייה ומכנסיים קצרים";
  else if (o.feels >= 23) title = o.laterMin <= 20 ? "חולצה קצרה וקצרים, שכבה קלה לערב" : "חולצה קצרה ומכנסיים קצרים";
  else if (o.feels >= 20) title = "חולצה קצרה, סווטשירט בתיק";
  else if (o.feels >= 17) title = "חולצה ארוכה וסוודר קל";
  else if (o.feels >= 13) title = "שכבות ומעיל קל";
  else if (o.feels >= 9) title = "מעיל חם וצעיף";
  else title = "להתלבש חם־חם, כל השכבות";
  if (o.raining || o.rainProb >= 40) title += " + מטרייה ונעליים סגורות";
  if (o.wind >= 28 && o.feels < 24) title += " + שכבה חוסמת רוח";
  if (o.uvMax >= 6) title += " + קרם הגנה וכובע";
  return title;
}

async function fetchWeather(entry) {
  const tz = entry.timezone || "Asia/Jerusalem";
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + entry.lat +
    "&longitude=" + entry.lon +
    "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m" +
    "&hourly=apparent_temperature,precipitation_probability,weather_code" +
    "&daily=temperature_2m_max,precipitation_probability_max,uv_index_max" +
    "&timezone=" + encodeURIComponent(tz) + "&forecast_days=2";
  const res = await fetch(url);
  if (!res.ok) throw new Error("weather " + res.status);
  return res.json();
}

export function buildMessage(slot, entry, d) {
  const cur = d.current;
  const nowIdx = Math.max(0, d.hourly.time.findIndex((t) => t >= cur.time.slice(0, 13) + ":00"));
  const next12 = d.hourly.apparent_temperature.slice(nowIdx, nowIdx + 12);
  const next6Rain = d.hourly.precipitation_probability.slice(nowIdx, nowIdx + 6);
  const o = {
    feels: cur.apparent_temperature,
    maxFeels: Math.max(...next12, cur.apparent_temperature),
    laterMin: Math.min(...next12, cur.apparent_temperature),
    rainProb: Math.max(...next6Rain, 0),
    raining: RAIN_CODES.includes(cur.weather_code),
    wind: cur.wind_speed_10m,
    uvMax: slot === "morning" ? (d.daily.uv_index_max[0] || 0) : 0,
  };
  const place = entry.place ? " ב" + entry.place : "";
  let title, body;
  if (slot === "morning") {
    /* Dress for the day, not just the cold early morning. */
    const dayO = { ...o, feels: Math.max(o.feels, Math.min(o.maxFeels, o.feels + 6)) };
    title = "מה ללבוש היום 👕";
    body = outfit(dayO) + ". עכשיו " + r(cur.temperature_2m) + "°" + place +
      ", מקסימום " + r(d.daily.temperature_2m_max[0]) + "°, UV " + r(o.uvMax) + ".";
    if (o.feels < 13) body += " בבוקר קריר — שכבה חמה שאפשר להוריד.";
    if (o.uvMax >= 4 && d.daily.temperature_2m_max[0] >= 24 && (d.daily.precipitation_probability_max[0] || 0) < 50) {
      body += " שווה ים 🏖️";
    }
  } else if (slot === "afternoon") {
    title = "מה ללבוש להמשך היום 👕";
    body = outfit(o) + ". עכשיו " + r(cur.temperature_2m) + "°" + place +
      ", בערב ירד לכ־" + r(o.laterMin) + "° מורגש.";
  } else {
    title = "מה ללבוש הערב 👕";
    body = outfit(o) + ". עכשיו " + r(cur.temperature_2m) + "°" + place + ".";
    const tomorrowRain = d.daily.precipitation_probability_max[1] || 0;
    if (tomorrowRain >= 50) body += " מחר גשום (" + r(tomorrowRain) + "%) — תכין מטרייה.";
  }
  return { title, body, url: "https://matandar.github.io/what-to-wear/" };
}

export async function sendSlot(slot) {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) throw new Error("VAPID keys not configured");
  webpush.setVapidDetails("https://matandar.github.io/what-to-wear/", publicKey, privateKey);

  const map = await readSubscriptions();
  const entries = Object.entries(map);
  if (!entries.length) {
    console.log("no subscriptions yet");
    return { sent: 0 };
  }

  let sent = 0;
  let changed = false;
  for (const [id, entry] of entries) {
    try {
      const weather = await fetchWeather(entry);
      const message = buildMessage(slot, entry, weather);
      await webpush.sendNotification(entry.subscription, JSON.stringify(message), { TTL: 3600 });
      sent += 1;
    } catch (err) {
      const status = err && err.statusCode;
      if (status === 404 || status === 410) {
        delete map[id];
        changed = true;
        console.log("removed expired subscription", id);
      } else {
        console.error("send failed", id, status || "", err && err.message);
      }
    }
  }
  if (changed) await writeSubscriptions(map);
  console.log(slot, "sent", sent, "of", entries.length);
  return { sent };
}
