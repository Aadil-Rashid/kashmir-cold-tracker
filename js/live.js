// Weather for the exact spot the user is standing on, asked directly from Open-Meteo.
import { LIMITS } from "./config.js";
import { kashmirNow, fromLive, sameDateLastYear, addDays, nightLow } from "./logic.js";
import { store } from "./page.js";

const KEY = "live-gem"; // a new name when the source changes, so an old answer is not reused
const MODEL = "gem_seamless"; // temperatures only, the same as in scripts/update_data.py

export function findUser() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("no location"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3) }),
      reject, { timeout: 15000, maximumAge: 600000 });
  });
}

async function ask(url, params) {
  const response = await fetch(`${url}?${new URLSearchParams({ ...params, timezone: "Asia/Kolkata" })}`,
    { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
  return response.json();
}

/**
 * The answer is kept for 30 minutes under the name of the nearest area, never with the
 * coordinates, because the location itself must not be saved.
 */
export async function liveWeather(place, nearest) {
  const saved = store.get(KEY);
  const age = saved ? Date.now() - Date.parse(saved.data.updated) : Infinity;
  if (saved && saved.id === nearest.area.id && age >= 0 && age < LIMITS.liveCacheMinutes * 60000 &&
      saved.data.hourly.start === kashmirNow().date) return saved.data;

  const now = kashmirNow();
  const spot = { latitude: place.lat, longitude: place.lon };
  const url = "https://api.open-meteo.com/v1/forecast", span = { past_days: 31, forecast_days: 8 };
  const [temps, sky] = await Promise.all([
    ask(url, { ...spot, ...span, models: MODEL, current: "temperature_2m", hourly: "temperature_2m", daily: "temperature_2m_max" }),
    ask(url, { ...spot, ...span, current: "weather_code", hourly: "snowfall,precipitation_probability,weather_code", daily: "weather_code,sunrise,sunset" }),
  ]);
  if (temps.hourly.time[0] !== sky.hourly.time[0]) throw new Error("the two answers cover different days");
  const raw = Object.fromEntries(["current", "hourly", "daily"].map((part) => [part, { ...sky[part], ...temps[part] }]));
  const data = fromLive(raw, now, new Date().toISOString());

  const other = sameDateLastYear(data.lastNight.date);
  data.lastYearLow = null;
  if (other) {
    try {
      const old = await ask("https://historical-forecast-api.open-meteo.com/v1/forecast",
        { ...spot, hourly: "temperature_2m", models: MODEL, start_date: addDays(other, -1), end_date: other });
      data.lastYearLow = nightLow({ start: addDays(other, -1), temp: old.hourly.temperature_2m }, other);
    } catch { /* shown as "No data" */ }
  }
  store.set(KEY, { id: nearest.area.id, data });
  return data;
}

