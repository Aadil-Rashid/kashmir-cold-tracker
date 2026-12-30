// Things every page needs: small helpers, icons, colours, loading data, offline use.
import { kashmirNow, clock, longDate, addDays } from "./logic.js";

// ---------- Making elements ----------

/** h("p", {class: "x"}, "text", child). Text is always set as text, never as HTML. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value === null || value === undefined) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const PATHS = {
  sun: "M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  sunup: "M3 20h18M6 16a6 6 0 0 1 12 0M12 7V2M9 4.5l3-3 3 3M3 13l1.5.8M21 13l-1.5.8",
  sundown: "M3 20h18M6 16a6 6 0 0 1 12 0M12 1.5v5M9 4l3 3 3-3M3 13l1.5.8M21 13l-1.5.8",
  breeze: "M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 19h6",
  flake: "M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5",
  flakes: "M9 2v14M3 5.5l12 7M15 5.5l-12 7M18 14v8M14.5 16l7 4M21.5 16l-7 4",
  snow: "M7 13a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 18 6.5 3.5 3.5 0 0 1 17.5 13ZM8 17v.01M12 17v.01M16 17v.01M10 21v.01M14 21v.01",
  rain: "M7 13a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 18 6.5 3.5 3.5 0 0 1 17.5 13ZM8 17l-1 4M12.5 17l-1 4M17 17l-1 4",
  cloud: "M7 18a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 18 11.5a3.3 3.3 0 0 1-.5 6.5Z",
  alert: "M12 3 2 20.5h20ZM12 10v5M12 17.8v.01",
  pin: "M12 22s7-7 7-12.5a7 7 0 0 0-14 0C5 15 12 22 12 22ZM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z",
  share: "M4 12v8h16v-8M12 15V3M7.5 7.5 12 3l4.5 4.5",
  clock: "M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19ZM12 7v5l3.5 2",
  air: "M4 6h10M4 11h16M4 16h8M18 6h2M16 16h4",
  moon: "M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z",
  warm: "M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0ZM12 9v8",
  medal: "M12 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM8.5 13 7 21.5l5-3 5 3-1.5-8.5",
  dates: "M4 6h16v15H4ZM4 11h16M8 3v5M16 3v5",
  list: "M4 6h16M4 12h16M4 18h16",
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}

export const line = (iconName, ...content) => h("p", { class: "line" }, icon(iconName), h("span", {}, content));

// ---------- Browser storage, which may be blocked ----------

export const store = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* the page works without it */ }
  },
};

// ---------- Data ----------

/** Loads a JSON file. `offline` is true when the service worker answered from its saved copy. */
export async function load(path) {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return { data: await response.json(), offline: response.headers.get("x-saved-copy") === "1" };
}

/** "today at 9:20 AM", "yesterday at ..." or "28 December at ..." */
export function whenText(updated, now) {
  const at = kashmirNow(Date.parse(updated));
  const day = at.date === now.date ? "today" : at.date === addDays(now.date, -1) ? "yesterday" : longDate(at.date);
  return `${day} at ${clock(at.hour, at.minute)}`;
}

// ---------- Light and dark ----------

function setUpTheme() {
  const button = document.getElementById("theme");
  const show = (theme) => {
    document.documentElement.dataset.theme = theme;
    button.replaceChildren(icon(theme === "dark" ? "sun" : "moon"), theme === "dark" ? "Use light colours" : "Use dark colours");
  };
  show(document.documentElement.dataset.theme || "light");
  button.addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    store.set("theme", theme);
    show(theme);
    document.dispatchEvent(new Event("themechange"));
  });
}

export function startPage() {
  setUpTheme();
  // On "localhost" the offline copy would hide edits, so it is only used elsewhere.
  if ("serviceWorker" in navigator && location.hostname !== "localhost") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}
