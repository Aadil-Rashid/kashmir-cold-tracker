// The rules of the app, with no page code, so they can be tested with node --test.
// Dates are "YYYY-MM-DD" text and hours are Kashmir time (Asia/Kolkata) everywhere.
import { LIMITS, TEXT, CHILLAI } from "./config.js";

// ---------- Dates ----------

const DAY = 86400000;

export function kashmirNow(ms = Date.now()) {
  const d = new Date(ms + 5.5 * 3600000); // India has one time zone and no summer time
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}

export const daysApart = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
export const addDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const weekday = (date) => WEEKDAYS[new Date(Date.parse(date)).getUTCDay()];
export function longDate(date, withYear = false) {
  const [y, m, d] = date.split("-");
  return `${+d} ${MONTHS[m - 1]}${withYear ? " " + y : ""}`;
}
export const shortDate = (date) => `${+date.slice(8)} ${MONTHS[+date.slice(5, 7) - 1].slice(0, 3)}`;

export function clock(hour, minute = null) {
  const h = ((hour + 11) % 12) + 1;
  return `${h}${minute === null ? "" : ":" + String(minute).padStart(2, "0")} ${hour % 24 < 12 ? "AM" : "PM"}`;
}

// ---------- Nights: 18:00 the day before to 09:00 on the date ----------

export const lastNightDate = (now) => (now.hour >= 9 ? now.date : addDays(now.date, -1));
export const tonightDate = (now) => addDays(lastNightDate(now), 1);

/** Lowest of the 16 hourly values of a night. `hourly` is {start, temp}. null if any is missing. */
export function nightLow(hourly, date) {
  const first = daysApart(hourly.start.slice(0, 10), date) * 24 - 6;
  let low = Infinity;
  for (let i = first; i <= first + 15; i++) {
    const t = hourly.temp[i];
    if (t === null || t === undefined) return null;
    low = Math.min(low, t);
  }
  return low;
}

/**
 * Picks last night and tonight for this moment out of saved data, which may be from an
 * earlier day. A forecast is never passed off as a recorded night: `last` is null until
 * the night has been saved as finished, and `recorded` then holds the newest one that has.
 */
export function pickNights(data, now) {
  const last = lastNightDate(now), tonight = tonightDate(now);
  const day = data.week.find((d) => d.date === tonight);
  return {
    last: data.lastNight.date === last ? data.lastNight.low : null,
    recorded: data.lastNight,
    tonight: data.tonight.date === tonight ? data.tonight.low : day ? day.low : null,
    lastDate: last,
    tonightDate: tonight,
  };
}

// ---------- Words for a temperature ----------

export function coldWord(temp) {
  if (temp === null || temp === undefined) return null;
  return LIMITS.words.find((w) => ("above" in w ? temp > w.above : temp >= w.from));
}

export const wholeDegrees = (temp) => Math.round(temp) + 0; // + 0 turns -0 into 0
export const degrees = (temp) =>
  temp === null || temp === undefined ? TEXT.noData : `${String(wholeDegrees(temp)).replace("-", "\u2212")}\u00a0°C`;

export function inWords(temp) {
  const n = wholeDegrees(temp), size = Math.abs(n);
  if (n === 0) return temp < 0 ? "Just below freezing" : "At freezing point";
  return `${size} ${size === 1 ? "degree" : "degrees"} ${n < 0 ? "below" : "above"} freezing`;
}

// ---------- Hourly helpers ----------

/** Position of an hour in the saved hourly lists, which start at midnight of `start`. */
const hourIndex = (start, date, hour) => daysApart(start.slice(0, 10), date) * 24 + hour;

/** The hours in [from, to) as [{temp, snow, chance, code}], or null if any value is missing. */
function hoursBetween(hourly, from, to) {
  const out = [];
  for (let i = from; i < to; i++) {
    const h = { temp: hourly.temp[i], snow: hourly.snow[i], chance: hourly.chance[i], code: hourly.code[i] };
    if (Object.values(h).some((v) => v === null || v === undefined)) return null;
    out.push(h);
  }
  return out;
}

export function tempNow(hourly, now) {
  return hourly.temp[hourIndex(hourly.start, now.date, now.hour)] ?? null;
}

const isSnowCode = (code) => (code >= 71 && code <= 77) || code === 85 || code === 86;

/** One icon for a day: snow, rain, cloud or sun. */
export function dayIcon(code) {
  if (code === null || code === undefined) return null;
  if (isSnowCode(code)) return "snow";
  if (code >= 51) return "rain";
  return code >= 2 ? "cloud" : "sun";
}

// ---------- Snow line ----------

export function snowOutlook(hourly, now) {
  const evening = now.hour >= LIMITS.eveningHour;
  const label = evening ? "Snow tonight" : "Snow today";
  const from = hourIndex(hourly.start, now.date, now.hour);
  const to = hourIndex(hourly.start, now.date, 24) + (evening ? 9 : 0);
  if (isSnowCode(hourly.code[from])) return { key: "now", label: "", text: TEXT.snow.now };
  const hours = hoursBetween(hourly, from, to);
  if (!hours) return { key: "none", label, text: TEXT.noData };

  const total = hours.reduce((sum, h) => sum + h.snow, 0);
  const chance = Math.max(...hours.map((h) => h.chance));
  const { mostLikely, likely, smallChance, smallChanceTemp } = LIMITS.snow;
  let key = "notLikely";
  if (total > 0) key = chance >= mostLikely ? "mostLikely" : chance >= likely ? "likely" : "smallChance";
  else if (hours.some((h) => h.chance >= smallChance && h.temp <= smallChanceTemp)) key = "smallChance";
  else if (chance >= smallChance) key = "rain"; // wet, but every such hour is too warm for snow
  return { key, label, text: TEXT.snow[key] };
}

// ---------- Best time to go out ----------

function bestRun(hourly, date) {
  const { from, to, minTemp, hourBeforeAbove, chanceBelow } = LIMITS.bestTime;
  const midnight = hourIndex(hourly.start, date, 0);
  const hours = hoursBetween(hourly, midnight, midnight + 24);
  if (!hours) return null;
  let best = { length: 0 }, length = 0;
  for (let h = from; h < to; h++) {
    const good = hours[h].temp >= minTemp && hours[h - 1].temp > hourBeforeAbove &&
      hours[h].snow === 0 && hours[h].chance < chanceBelow;
    length = good ? length + 1 : 0;
    if (length > best.length) best = { length, from: h - length + 1, to: h + 1 };
  }
  return { ...best, snow: hours.some((h) => h.snow > 0) };
}

/** lows: {today: last night's low, tomorrow: tonight's expected low}. */
export function bestTime(hourly, now, lows) {
  const plan = (day) => {
    const run = bestRun(hourly, day === "today" ? now.date : addDays(now.date, 1));
    if (!run) return { kind: "none", day };
    if (lows[day] !== null && lows[day] > LIMITS.bestTime.hideWhenLowAbove && !run.snow) return { kind: "hide", day };
    if (!run.length) return { kind: "stay", day };
    return { kind: "time", day, from: run.from, to: run.to, iceBefore: lows[day] === null || lows[day] < 1 };
  };
  if (now.hour >= LIMITS.bestTime.to) return plan("tomorrow");
  const today = plan("today");
  return today.kind === "time" && now.hour >= today.to ? plan("tomorrow") : today;
}

export function bestTimeText(best) {
  const t = TEXT.bestTime;
  if (best.kind === "stay") return `${t.stay[best.day]} ${t.ifYouMust}`;
  if (best.kind !== "time") return "";
  const day = best.day === "tomorrow" ? " tomorrow" : "";
  return `${t.lead}${day}: ${clock(best.from)} to ${clock(best.to)}. ` +
    `${best.iceBefore ? t.iceBefore + " " : ""}${t.shade}`;
}

// ---------- Air ----------

/** air: {start, aqi: 48 hourly values}. Returns {key, day, worst}, key null when there is no data. */
export function airLevel(air, now) {
  const evening = now.hour >= LIMITS.eveningHour;
  const day = evening ? "tomorrow" : "today";
  if (!air) return { key: null, day };
  const start = air.start.slice(0, 10);
  const from = evening ? hourIndex(start, now.date, 24 + LIMITS.airTomorrow.from) : hourIndex(start, now.date, now.hour);
  const to = evening ? hourIndex(start, now.date, 24 + LIMITS.airTomorrow.to) : hourIndex(start, now.date, 23);
  const values = [];
  for (let i = from; i <= to; i++) values.push(air.aqi[i]);
  if (values.some((v) => v === null || v === undefined)) return { key: null, day };
  const worst = Math.max(...values), { okay, notGood, bad } = LIMITS.air;
  return { key: worst <= okay ? "okay" : worst <= notGood ? "notGood" : worst <= bad ? "bad" : "veryBad", day, worst };
}

/** The air number for this hour: {value, key, word, place}, place 0-100 along a five-colour scale. null without data. */
export function aqiNow(air, now) {
  const value = air?.aqi[hourIndex(air.start, now.date, now.hour)];
  if (value === null || value === undefined) return null;
  const { aqiBands } = LIMITS, i = aqiBands.findIndex((b) => value <= b.upTo);
  const from = i ? aqiBands[i - 1].upTo : 0, to = Math.min(aqiBands[i].upTo, 300);
  const place = (i + Math.min(1, (value - from) / (to - from))) * (100 / aqiBands.length);
  return { value: Math.round(value), key: aqiBands[i].key, word: aqiBands[i].word, place };
}

export const airText = (level) =>
  level.key === null ? `Air: ${TEXT.noData}` : level.key === "okay" ? TEXT.air.okay : TEXT.air[level.key][level.day];

// ---------- Warnings ----------

/** Which warnings apply tonight. `others` is sorted with the most serious first. */
export function warnings(low) {
  if (low === null) return { carbonMonoxide: false, others: [] };
  const others = [];
  if (low < LIMITS.severeBelow) others.push("severe");
  if (low < LIMITS.blackIceBelow) others.push("blackIce");
  if (low < LIMITS.pipesBelow) others.push("pipes");
  return { carbonMonoxide: low < LIMITS.carbonMonoxideBelow, others };
}

// ---------- Freezing hours ----------

/**
 * When it goes below 0 around tonight's coldest hour, and when it comes back above.
 * from/to are {hour, day} with day 0 = the evening's date, 1 = the morning's date.
 * `to` is null when it is still below 0 at the end of the saved hours.
 */
export function freezingHours(hourly, now) {
  const tonight = tonightDate(now);
  const start = hourIndex(hourly.start, tonight, -6);
  let coldest = -1;
  for (let i = start; i <= start + 15; i++) {
    if (hourly.temp[i] === null || hourly.temp[i] === undefined) return null;
    if (coldest < 0 || hourly.temp[i] < hourly.temp[coldest]) coldest = i;
  }
  if (hourly.temp[coldest] >= 0) return { never: true };
  let a = coldest, b = coldest;
  while (a > 0 && hourly.temp[a - 1] < 0) a--;
  while (b < hourly.temp.length && hourly.temp[b] < 0) b++;
  const at = (i) => ({ date: addDays(hourly.start.slice(0, 10), Math.floor(i / 24)), hour: i % 24 });
  return { from: at(a), to: b < hourly.temp.length ? at(b) : null };
}

export function freezingText(f, now) {
  if (!f) return `Below zero tonight: ${TEXT.noData}`;
  if (f.never) return "It should stay above zero tonight.";
  const current = `${now.date}T${String(now.hour).padStart(2, "0")}`;
  const key = (p) => `${p.date}T${String(p.hour).padStart(2, "0")}`;
  const begun = key(f.from) <= current;
  if (!f.to) return begun ? "Below zero now, and all of tomorrow too." : `Below zero from ${clock(f.from.hour)}, and all of the next day too.`;
  const end = `${clock(f.to.hour)}${f.to.date === now.date ? "" : " tomorrow"}`;
  return begun ? `Below zero now, until ${end}.` : `Below zero from ${clock(f.from.hour)} to ${end}.`;
}

// ---------- Chillai Kalan ----------

/** {name, day, days, about}, or {countdown} before 21 December, or null outside winter. */
export function chillai(date) {
  const year = +date.slice(0, 4), month = +date.slice(5, 7);
  for (const period of CHILLAI) {
    const startYear = period.start.startsWith("12") && month < 6 ? year - 1 : year;
    const day = daysApart(`${startYear}-${period.start}`, date) + 1;
    if (day >= 1 && day <= period.days) return { ...period, day };
  }
  if (month >= 11) return { countdown: daysApart(date, `${year}-${CHILLAI[0].start}`) };
  return null;
}

/** The 40 nights of this winter's Chillai Kalan: [{day, date, low}], low null if not over yet. */
export function chillaiNights(season) {
  const first = `${season.start.slice(0, 4)}-${CHILLAI[0].start}`;
  return Array.from({ length: CHILLAI[0].days }, (_, i) => {
    const date = addDays(first, i);
    return { day: i + 1, date, low: season.low[daysApart(season.start, date)] ?? null };
  });
}

// ---------- Season records ----------

/** Rank of a night among all nights so far, and the coldest night. null if there is no record. */
export function seasonStats(season, date) {
  if (!season) return null;
  const nights = season.low.map((low, i) => ({ low, date: addDays(season.start, i) }))
    .filter((n) => n.low !== null && n.date <= date);
  const last = nights.find((n) => n.date === date);
  if (!nights.length) return null;
  const coldest = nights.reduce((a, b) => (b.low < a.low ? b : a));
  const earlier = nights.filter((n) => n.date < date);
  return {
    coldest,
    count: nights.length,
    rank: last ? 1 + nights.filter((n) => n.low < last.low).length : null,
    newLow: Boolean(last && earlier.length && earlier.every((n) => last.low < n.low)),
  };
}

/** True while the saved season is still the running winter, 1 November to 31 March. */
export function sameWinter(season, date) {
  return Boolean(season) && date >= season.start && date <= `${+season.start.slice(0, 4) + 1}-03-31`;
}

export function ordinal(n) {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th";
  return n + tail;
}

export const rankText = (stats) =>
  stats.rank === 1 ? "Coldest night so far" : `${ordinal(stats.rank)} coldest night so far`;

export function sameDateLastYear(date) {
  const other = `${date.slice(0, 4) - 1}${date.slice(4)}`;
  return addDays(other, 0) === other ? other : null; // 29 February has no partner
}

/** "13 degrees colder than last year", from the whole numbers people see on the page. */
export function comparedWithLastYear(low, before) {
  if (low === null || before === null) return null;
  const gap = wholeDegrees(low) - wholeDegrees(before), size = Math.abs(gap);
  if (!gap) return "The same as last year";
  return `${size} ${size === 1 ? "degree" : "degrees"} ${gap < 0 ? "colder" : "warmer"} than last year`;
}

export function lowLastYear(lastWinter, date) {
  const other = sameDateLastYear(date);
  return lastWinter && other ? lastWinter.low[daysApart(lastWinter.start, other)] ?? null : null;
}

// ---------- Places ----------

export function distanceKm(aLat, aLon, bLat, bLon) {
  const rad = Math.PI / 180;
  const s = Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLon - aLon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}

export function nearestArea(areas, lat, lon) {
  return areas.map((area) => ({ area, km: distanceKm(lat, lon, area.latitude, area.longitude) }))
    .reduce((a, b) => (b.km < a.km ? b : a));
}

// ---------- A live answer from Open-Meteo, in the same shape as data/areas/<id>.json ----------

export function fromLive(raw, now, updated) {
  const all = { start: raw.hourly.time[0].slice(0, 10), temp: raw.hourly.temperature_2m };
  const last = lastNightDate(now), tonight = tonightDate(now);
  const offset = daysApart(all.start, now.date) * 24;
  const two = (list) => list.slice(offset, offset + 48);
  const day = Object.fromEntries(raw.daily.time.map((d, i) => [d, i]));
  const nights = Array.from({ length: 30 }, (_, i) => addDays(last, i - 29));
  const data = {
    updated,
    lastNight: { date: last, low: nightLow(all, last) },
    tonight: { date: tonight, low: nightLow(all, tonight) },
    current: raw.current?.temperature_2m ?? null,
    hourly: {
      start: now.date, temp: two(raw.hourly.temperature_2m), snow: two(raw.hourly.snowfall),
      chance: two(raw.hourly.precipitation_probability), code: two(raw.hourly.weather_code),
    },
    sun: [now.date, addDays(now.date, 1)].map((date) => ({
      date, up: raw.daily.sunrise[day[date]].slice(11, 16), down: raw.daily.sunset[day[date]].slice(11, 16),
    })),
    week: raw.daily.time.filter((d) => d >= now.date).map((date) => ({
      date, low: nightLow(all, date), high: raw.daily.temperature_2m_max[day[date]], code: raw.daily.weather_code[day[date]],
    })),
    history: {
      start: nights[0],
      low: nights.map((d) => nightLow(all, d)),
      high: nights.map((d) => (d < now.date ? raw.daily.temperature_2m_max[day[d]] ?? null : null)),
    },
  };
  if (data.tonight.low === null) throw new Error("live answer is incomplete");
  return data;
}
