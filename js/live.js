// Weather for the exact spot the user is standing on, asked directly from Open-Meteo.
import { LIMITS } from "./config.js";
import { kashmirNow, fromLive, sameDateLastYear, addDays, nightLow } from "./logic.js";
import { store } from "./page.js";

const KEY = "live";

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
  const raw = await ask("https://api.open-meteo.com/v1/forecast", {
    ...spot, current: "temperature_2m,weather_code",
    hourly: "temperature_2m,snowfall,precipitation_probability,weather_code",
    daily: "temperature_2m_max,weather_code,sunrise,sunset", past_days: 31, forecast_days: 8,
  });
  const data = fromLive(raw, now, new Date().toISOString());

  const other = sameDateLastYear(data.lastNight.date);
  data.lastYearLow = null;
  if (other) {
    try {
      const old = await ask("https://archive-api.open-meteo.com/v1/archive",
        { ...spot, hourly: "temperature_2m", start_date: addDays(other, -1), end_date: other });
      data.lastYearLow = nightLow({ start: addDays(other, -1), temp: old.hourly.temperature_2m }, other);
    } catch { /* shown as "No data" */ }
  }
  store.set(KEY, { id: nearest.area.id, data });
  return data;
}

