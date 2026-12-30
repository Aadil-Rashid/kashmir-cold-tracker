// The home page.
import { LIMITS, TEXT } from "./config.js";
import * as L from "./logic.js";
import { h, icon, line, load, store, startPage, whenText } from "./page.js";
import { findUser, liveWeather } from "./live.js";
import { monthChart, fortyBoxes } from "./charts.js";
import { shareCard } from "./card.js";

const $ = (id) => document.getElementById(id);
const view = $("view"), notices = $("notices"), locate = $("locate");
const TITLES = { snow: "Snow", rain: "Rain", cloud: "Cloudy", sun: "Sunny" };
let areas = [];
let turn = 0; // so a slow answer for an earlier choice is thrown away

// ---------- Choosing a place ----------

function setPicker(open) {
  $("picker").hidden = !open;
  $("change").setAttribute("aria-expanded", String(open));
}

function fillPicker(area) {
  const names = [...new Set(areas.map((a) => a.district))];
  const option = (value, text) => h("option", { value }, text);
  $("district").replaceChildren(option("", "Choose a district"), ...names.map((n) => option(n, n)));
  $("district").value = area?.district ?? "";
  fillAreas(area);
}

function fillAreas(area) {
  const list = areas.filter((a) => a.district === $("district").value).sort((a, b) => a.name.localeCompare(b.name));
  $("area").replaceChildren(h("option", { value: "" }, list.length ? "Choose an area" : "Choose a district first"),
    ...list.map((a) => h("option", { value: a.id }, a.name)));
  $("area").disabled = !list.length;
  $("area").value = area?.id ?? "";
}

/** Before a place is chosen the button and the lists are large; after that they make room for the weather. */
function placeChosen() {
  $("hint").hidden = true;
  $("change").hidden = false;
  locate.classList.remove("large");
  setPicker(false);
}

function firstVisit() {
  $("hint").hidden = false;
  setPicker(true);
  view.replaceChildren();
}

function notice(text, bad = false) {
  notices.append(h("p", { class: bad ? "notice bad" : "notice" }, text));
}

// ---------- First screen ----------

function warningBox(key, red) {
  const w = TEXT[key];
  return h("p", { class: red ? "warn red" : "warn" }, icon("alert"), " ", h("strong", {}, w.title), w.body ? " " + w.body : "");
}

function firstScreen(place, data, now, nights, share) {
  const low = nights.tonight, word = L.coldWord(low);
  const lastLow = nights.last ?? nights.recorded.low;
  const snow = L.snowOutlook(data.hourly, now);
  const air = L.airLevel(data.air, now);
  const best = L.bestTime(data.hourly, now, { today: lastLow, tomorrow: low });
  const { carbonMonoxide, others } = L.warnings(low);
  const hidden = others.slice(1).map((key) => warningBox(key, key === "severe"));
  hidden.forEach((el) => { el.hidden = true; });

  let bestLine = null;
  if (air.key !== "veryBad" && best.kind !== "hide") {
    bestLine = line("clock", best.kind === "none" ? `Best time to go out: ${TEXT.noData}` : L.bestTimeText(best));
  }
  return h("section", { class: "card now", "aria-label": "Tonight" },
    h("div", {}, h("h1", {}, place.title, " ", h("small", {}, place.detail)), h("p", {}, "Tonight\u2019s expected low")),
    h("div", { class: "big" }, h("b", {}, L.degrees(low)),
      word && h("p", {}, h("span", { class: `word ${word.key}` }, icon(word.icon), word.word), h("strong", {}, L.inWords(low)))),
    h("p", { class: "soft" }, TEXT.estimate),
    line(snow.key === "rain" ? "rain" : "snow", h("strong", {}, snow.label ? `${snow.label}: ` : ""), snow.text),
    bestLine,
    air.key && air.key !== "okay" ? line("air", h("strong", {}, L.airText(air))) : null,
    carbonMonoxide && warningBox("carbonMonoxide", true),
    others.length > 0 && warningBox(others[0], others[0] === "severe"),
    hidden,
    h("div", { class: "row" },
      hidden.length > 0 && h("button", { type: "button", class: "button", onclick: (e) => {
        hidden.forEach((el) => { el.hidden = false; });
        e.currentTarget.remove();
      } }, "See all warnings"),
      share?.button),
    share?.says);
}

function shareButton(place, data, nights, lastYear) {
  const night = nights.recorded;
  if (night.low === null) return null;
  const says = h("p", { role: "status", hidden: true });
  const home = new URL("./", location.href);
  const button = h("button", { type: "button", class: "button main", onclick: async () => {
    button.disabled = true;
    let result;
    try {
      result = await shareCard({ place: place.title, date: night.date, low: night.low, lastYear,
        address: (home.host + home.pathname).replace(/\/$/, ""), link: `${home.href}?area=${place.id}` });
    } catch { result = "failed"; }
    button.disabled = false;
    says.hidden = !["saved", "failed"].includes(result);
    says.textContent = result === "saved" ? "The picture is saved on your phone. You can now send it on WhatsApp."
      : "The picture could not be made. Please try again.";
  } }, icon("share"), "Share on WhatsApp");
  return { button, says };
}

// ---------- See more ----------

function lastNightLine(nights, now) {
  if (nights.last !== null) return line("moon", "Last night: ", h("strong", {}, `${L.degrees(nights.last)}, ${L.coldWord(nights.last).word}`));
  if (nights.recorded.low === null || nights.recorded.date >= now.date) return line("moon", `Last night: ${TEXT.noData}`);
  return line("moon", `Last night: ${TEXT.noData} yet. Night of ${L.longDate(nights.recorded.date)}: `, h("strong", {}, L.degrees(nights.recorded.low)));
}

function facts(place, data, now, nights, stats, lastYear) {
  const sun = data.sun.find((s) => s.date === now.date);
  const time = (t) => L.clock(+t.slice(0, 2), +t.slice(3));
  const current = L.tempNow(data.hourly, now) === null ? null : data.current ?? L.tempNow(data.hourly, now);
  const air = L.airLevel(data.air, now);
  const at = place.live ? ` in ${place.area.name}` : "";
  const night = nights.recorded;
  return h("section", { class: "card facts" },
    sun ? line("sunup", `Sun up ${time(sun.up)}, `, icon("sundown"), ` sun down ${time(sun.down)}`)
      : line("sun", `Sun up and sun down: ${TEXT.noData}`),
    lastNightLine(nights, now),
    line("warm", "Now: ", h("strong", {}, current === null ? TEXT.noData : `${L.degrees(current)}, ${L.coldWord(current).word}`)),
    line("clock", L.freezingText(L.freezingHours(data.hourly, now), now)),
    stats?.rank ? line("medal", h("strong", {}, L.rankText(stats)), `${at}, out of ${stats.count} nights since 1 November.`,
      stats.newLow && [" ", h("span", { class: "badge" }, icon("flake"), "New season low")]) : null,
    stats ? line("flake", `Coldest night this winter${at}: `, h("strong", {}, L.degrees(stats.coldest.low)), ` on ${L.longDate(stats.coldest.date)}.`) : null,
    line("dates", nights.last !== null ? "Last night " : `Night of ${L.longDate(night.date)} `, h("strong", {}, L.degrees(night.low)),
      ", same date last year ", h("strong", {}, L.degrees(lastYear)), "."),
    air.key === null || air.key === "okay" ? line("air", L.airText(air)) : null);
}

function chillaiCard(place, season, now) {
  const period = L.chillai(now.date);
  if (!period || !season) return null;
  const about = "Chillai Kalan: the 40 coldest days of winter.";
  if (period.countdown) {
    return h("section", { class: "card" }, h("h2", {}, `${period.countdown} ${period.countdown === 1 ? "day" : "days"} to Chillai Kalan`), h("p", {}, about));
  }
  const kalan = period.name === "Chillai Kalan";
  return h("section", { class: "card" },
    h("h2", {}, `${period.name}: day ${period.day} of ${period.days}`),
    h("p", {}, kalan ? about : `${period.name}: ${period.about}. The boxes show the 40 nights of Chillai Kalan.`),
    place.live && h("p", {}, `These nights are for ${place.area.name}.`),
    fortyBoxes(season, now.date));
}

function weekCard(week, now) {
  const days = week.filter((d) => d.date > now.date).slice(0, 7);
  if (!days.length) return null;
  return h("section", { class: "card" }, h("h2", {}, "The next 7 days"),
    h("ul", { class: "week" }, days.map((d) => {
      const sky = L.dayIcon(d.code);
      return h("li", {},
        h("span", { class: "day" }, L.weekday(d.date).slice(0, 3), " ", L.shortDate(d.date)),
        h("span", { class: "sky" }, sky ? [icon(sky), TITLES[sky]] : TEXT.noData),
        h("span", { class: "temps" }, "Night ", h("strong", {}, L.degrees(d.low)), ", day ", h("strong", {}, L.degrees(d.high))),
        d.low !== null && d.low < LIMITS.forecastBadgeBelow && h("span", { class: "badge" }, icon("alert"), "Very cold night"));
    })),
    h("p", { class: "explain" }, "The night is the one that ends that morning."));
}

// ---------- Putting a place on the page ----------

function show(place, data, message) {
  const now = L.kashmirNow();
  const nights = L.pickNights(data, now);
  const lastYear = place.live ? data.lastYearLow : L.lowLastYear(data.lastWinter, nights.recorded.date);
  const season = L.sameWinter(data.season, nights.lastDate) ? data.season : null;
  const stats = L.seasonStats(season, nights.recorded.date);

  notices.replaceChildren();
  if (message) notice(message);
  if (data.offline) notice(`No internet. This weather was saved ${whenText(data.updated, now)}.`);
  if (Date.now() - Date.parse(data.updated) > LIMITS.staleHours * 3600000) {
    notice(`This weather is old. It was last updated ${whenText(data.updated, now)}.`, true);
  }

  placeChosen();
  view.replaceChildren(
    firstScreen(place, data, now, nights, shareButton(place, data, nights, lastYear)),
    h("div", { class: "more" },
      h("h2", {}, "See more"),
      facts(place, data, now, nights, stats, lastYear),
      chillaiCard(place, season, now),
      weekCard(data.week, now),
      monthChart(data.history),
      h("a", { class: "button wide", href: `district.html?d=${encodeURIComponent(place.area.district)}` }, icon("list"), `See all areas in ${place.area.district}`),
      h("p", { class: "soft" }, `Last updated ${whenText(data.updated, now)}.`)));
}

async function loadArea(area) {
  const { data, offline } = await load(`data/areas/${area.id}.json`);
  return { ...data, offline };
}

async function showArea(area, message) {
  const mine = ++turn;
  view.replaceChildren(h("p", { class: "card" }, `Loading the weather for ${area.name}…`));
  notices.replaceChildren();
  try {
    const data = await loadArea(area);
    if (mine !== turn) return;
    store.set("area", area.id);
    show({ id: area.id, area, title: area.name, detail: area.district }, data, message);
  } catch {
    if (mine !== turn) return;
    notice("The weather could not load. Please check your internet.", true);
    placeChosen();
    view.replaceChildren(h("button", { type: "button", class: "button main wide", onclick: () => showArea(area, message) }, "Try again"));
  }
}

async function useLocation() {
  const text = "Use my location";
  const label = (t) => locate.replaceChildren(icon("pin"), t);
  locate.disabled = true;
  label("Finding you…");
  notices.replaceChildren();
  const mine = ++turn;
  try {
    let spot;
    try { spot = await findUser(); } catch (error) {
      setPicker(true);
      notice(error.code === 1 ? "That is okay. Please choose your district and area below."
        : "We could not find where you are. Please choose your district and area below.");
      return;
    }
    const nearest = L.nearestArea(areas, spot.lat, spot.lon);
    if (nearest.km > LIMITS.outsideKashmirKm) {
      setPicker(true);
      notice("You seem to be outside Kashmir. Please choose a district and area below.");
      return;
    }
    label("Getting the weather…");
    const { area, km } = nearest;
    const [saved, live] = await Promise.allSettled([loadArea(area), liveWeather(spot, nearest)]);
    if (mine !== turn) return;
    if (live.status === "rejected") {
      await showArea(area, `The weather for your exact place is not available now. This is the saved weather for ${area.name}, the nearest area.`);
      return;
    }
    const base = saved.status === "fulfilled" ? saved.value : {};
    store.set("area", area.id);
    show({ id: area.id, area, live: true, title: `Near ${area.name}`, detail: `${km < 1 ? "less than 1" : Math.round(km)} km away` },
      { ...live.value, air: base.air, season: base.season, offline: false });
  } finally {
    locate.disabled = false;
    label(text);
  }
}

// ---------- Start ----------

async function start() {
  startPage();
  locate.prepend(icon("pin"));
  const wanted = new URLSearchParams(location.search).get("area") ?? store.get("area");
  try {
    ({ data: areas } = await load("data/areas.json"));
  } catch {
    view.replaceChildren(h("p", { class: "notice bad" }, "The page could not load. Please check your internet."),
      h("button", { type: "button", class: "button main wide", onclick: () => location.reload() }, "Try again"));
    return;
  }
  const area = areas.find((a) => a.id === wanted);
  fillPicker(area);
  locate.addEventListener("click", useLocation);
  $("change").addEventListener("click", () => setPicker($("picker").hidden));
  $("district").addEventListener("change", () => fillAreas());
  $("area").addEventListener("change", () => {
    const chosen = areas.find((a) => a.id === $("area").value);
    if (chosen) showArea(chosen);
  });
  if (area) await showArea(area); else firstVisit();
}
start();
