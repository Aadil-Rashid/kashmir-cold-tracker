// Run with: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../js/logic.js";

const at = (date, hour = 12) => ({ date, hour, minute: 0 });
const D = "2026-12-30", NEXT = "2026-12-31";

/** 48 hours from midnight of D. Each argument is a value or a function of the hour number 0-47. */
function hours({ temp = 5, snow = 0, chance = 0, code = 0 } = {}) {
  const fill = (v) => Array.from({ length: 48 }, (_, i) => (typeof v === "function" ? v(i) : v));
  return { start: `${D}T00:00`, temp: fill(temp), snow: fill(snow), chance: fill(chance), code: fill(code) };
}

test("Kashmir time is used whatever the phone is set to", () => {
  assert.deepEqual(L.kashmirNow(Date.UTC(2026, 11, 29, 18, 30)), { date: D, hour: 0, minute: 0 });
});

test("night definition: 18:00 to 09:00, both included", () => {
  const h = hours({ temp: (i) => ({ 41: -9, 42: -3, 47: -4 })[i] ?? 0 }); // 17:00, 18:00, 23:00
  h.temp.push(...Array(24).fill(0));
  h.temp[48 + 9] = -5;  // 09:00 counts
  h.temp[48 + 10] = -8; // 10:00 does not
  assert.equal(L.nightLow(h, "2027-01-01"), -5);
  h.temp[50] = null;
  assert.equal(L.nightLow(h, "2027-01-01"), null);
});

test("last night and tonight switch at 09:00", () => {
  assert.equal(L.lastNightDate(at(D, 8)), "2026-12-29");
  assert.equal(L.tonightDate(at(D, 8)), D);
  assert.equal(L.lastNightDate(at(D, 9)), D);
  assert.equal(L.tonightDate(at(D, 9)), NEXT);
});

test("old saved data never shows a forecast as a recorded night", () => {
  const data = { lastNight: { date: D, low: -6 }, tonight: { date: NEXT, low: -7 },
    week: [{ date: NEXT, low: -7 }, { date: "2027-01-01", low: -8 }] };
  const n = L.pickNights(data, at(NEXT, 10));
  assert.deepEqual([n.last, n.recorded.date, n.tonight], [null, D, -8]);
});

test("words beside temperatures", () => {
  const word = (t) => L.coldWord(t).word;
  assert.deepEqual([10.1, 10, 0.1, 0, -5, -5.1, -10, -10.1].map(word),
    ["Mild", "Cold", "Cold", "Freezing", "Freezing", "Very cold", "Very cold", "Dangerously cold"]);
  assert.equal(L.inWords(-6), "6 degrees below freezing");
  assert.equal(L.inWords(-1), "1 degree below freezing");
  assert.equal(L.degrees(-0.3), "0\u00a0°C");
  assert.equal(L.degrees(null), "No data");
});

test("snow likelihood", () => {
  const key = (h, hour = 12) => L.snowOutlook(hours(h), at(D, hour)).key;
  assert.equal(key({ snow: 0.1, chance: 70 }), "mostLikely");
  assert.equal(key({ snow: 0.1, chance: 69 }), "likely");
  assert.equal(key({ snow: 0.1, chance: 40 }), "likely");
  assert.equal(key({ snow: 0.1, chance: 39 }), "smallChance");
  assert.equal(key({ chance: 40, temp: 1 }), "smallChance");
  assert.equal(key({ chance: 40, temp: 1.1 }), "rain");
  assert.equal(key({ chance: 39, temp: -3 }), "notLikely");
  assert.equal(key({ code: 73 }), "now");
  assert.equal(key({ chance: null }), "none");
});

test("snow: the hours counted change at 18:00", () => {
  const evening = { snow: (i) => (i === 26 ? 1 : 0), chance: 80 }; // 02:00 tomorrow
  assert.deepEqual(L.snowOutlook(hours({ ...evening, temp: -2 }), at(D, 17)).label, "Snow today");
  assert.equal(L.snowOutlook(hours({ ...evening, temp: 5 }), at(D, 17)).key, "rain");
  assert.deepEqual(L.snowOutlook(hours(evening), at(D, 18)), { key: "mostLikely", label: "Snow tonight", text: "Most likely" });
  const late = { snow: (i) => (i === 33 ? 1 : 0), chance: 0 }; // 09:00 tomorrow is after the night
  assert.equal(L.snowOutlook(hours(late), at(D, 20)).key, "notLikely");
});

test("best time to go out", () => {
  const cold = { today: -6, tomorrow: -6 };
  // Above 0 from 10:00, 1 degree or more from 11:00, and freezing again at 15:00.
  const day = (i) => { const h = i % 24; return h < 10 || h >= 15 ? -3 : h === 10 ? 0.5 : 4; };
  const best = L.bestTime(hours({ temp: day }), at(D, 9), cold);
  assert.deepEqual([best.kind, best.day, best.from, best.to], ["time", "today", 11, 15]);
  assert.equal(L.bestTimeText(best), "Best time for elders and children: 11 AM to 3 PM. " +
    "Roads may be icy before that. Watch for ice in the shade.");
  assert.equal(L.bestTime(hours({ temp: day }), at(D, 14), cold).day, "today");
  assert.equal(L.bestTime(hours({ temp: day }), at(D, 15), cold).day, "tomorrow");

  // A thaw needs one hour above 0 before it counts.
  const jump = (i) => (i % 24 < 11 ? -1 : 4);
  assert.equal(L.bestTime(hours({ temp: jump }), at(D, 9), cold).from, 12);

  assert.equal(L.bestTime(hours({ temp: -1 }), at(D, 9), cold).kind, "stay");
  assert.equal(L.bestTime(hours({ temp: 5, chance: 40 }), at(D, 9), cold).kind, "stay");
  assert.equal(L.bestTime(hours({ temp: 5, snow: 0.1 }), at(D, 9), cold).kind, "stay");
  assert.equal(L.bestTime(hours({ temp: null }), at(D, 9), cold).kind, "none");
});

test("best time is hidden on mild days without snow", () => {
  const mild = { today: 2.1, tomorrow: 2.1 };
  assert.equal(L.bestTime(hours(), at(D, 9), mild).kind, "hide");
  assert.equal(L.bestTime(hours(), at(D, 9), { today: 2, tomorrow: 2 }).kind, "time");
  assert.notEqual(L.bestTime(hours({ snow: (i) => (i === 20 ? 1 : 0) }), at(D, 9), mild).kind, "hide");
  assert.ok(!/\bsafe\b/i.test(JSON.stringify(L.bestTimeText({ kind: "time", day: "today", from: 9, to: 12 }))));
});

test("air quality levels", () => {
  const key = (v) => L.airLevel({ start: `${D}T00:00`, aqi: Array(48).fill(v) }, at(D)).key;
  assert.deepEqual([100, 101, 150, 151, 200, 201, null].map(key),
    ["okay", "notGood", "notGood", "bad", "bad", "veryBad", null]);
  assert.equal(L.airLevel(undefined, at(D)).key, null);
});

test("air: hours left today before 18:00, tomorrow's daytime after", () => {
  const air = { start: `${D}T00:00`, aqi: Array(48).fill(50) };
  air.aqi[8] = 300;       // already past at noon
  air.aqi[24 + 3] = 300;  // tomorrow 03:00, before the daytime
  assert.deepEqual(L.airLevel(air, at(D, 12)), { key: "okay", day: "today", worst: 50 });
  assert.deepEqual(L.airLevel(air, at(D, 18)), { key: "okay", day: "tomorrow", worst: 50 });
  air.aqi[24 + 18] = 160;
  assert.equal(L.airLevel(air, at(D, 18)).key, "bad");
});

test("air number: this hour's value, its colour and its place on the scale", () => {
  const air = { start: `${D}T00:00`, aqi: Array.from({ length: 48 }, (_, i) => i * 10) };
  assert.equal(L.aqiNow(air, at(D, 9)).value, 90);
  const keys = [50, 51, 100, 101, 150, 151, 200, 201].map((v) => L.aqiNow({ start: `${D}T00:00`, aqi: Array(48).fill(v) }, at(D)).key);
  assert.deepEqual(keys, ["good", "fair", "fair", "poor", "poor", "bad", "bad", "worst"]);
  assert.equal(L.aqiNow({ start: `${D}T00:00`, aqi: Array(48).fill(75) }, at(D)).place, 30);
  assert.equal(L.aqiNow({ start: `${D}T00:00`, aqi: Array(48).fill(480) }, at(D)).place, 100);
  assert.equal(L.aqiNow(air, at("2027-01-05")), null);
  assert.equal(L.aqiNow(undefined, at(D)), null);
});

test("compared with last year", () => {
  assert.equal(L.comparedWithLastYear(-11.9, 0.6), "13 degrees colder than last year");
  assert.equal(L.comparedWithLastYear(-1, -2), "1 degree warmer than last year");
  assert.equal(L.comparedWithLastYear(-2.1, -1.9), "The same as last year");
  assert.equal(L.comparedWithLastYear(-2, null), null);
});

test("warnings by expected low", () => {
  assert.deepEqual(L.warnings(0), { carbonMonoxide: false, others: [] });
  assert.deepEqual(L.warnings(-0.1), { carbonMonoxide: true, others: [] });
  assert.deepEqual(L.warnings(-5).others, []);
  assert.deepEqual(L.warnings(-5.1).others, ["blackIce", "pipes"]);
  assert.deepEqual(L.warnings(-10.1).others, ["severe", "blackIce", "pipes"]);
});

test("Chillai Kalan day count", () => {
  const show = (d) => { const c = L.chillai(d); return c && (c.countdown ?? `${c.name} ${c.day}`); };
  assert.equal(show("2026-12-20"), 1);
  assert.equal(show("2026-12-21"), "Chillai Kalan 1");
  assert.equal(show("2026-12-30"), "Chillai Kalan 10");
  assert.equal(show("2027-01-29"), "Chillai Kalan 40");
  assert.equal(show("2027-01-30"), "Chillai Khurd 1");
  assert.equal(show("2027-02-18"), "Chillai Khurd 20");
  assert.equal(show("2027-02-19"), "Chillai Bachha 1");
  assert.equal(show("2027-02-28"), "Chillai Bachha 10");
  assert.equal(show("2027-03-01"), null);
  assert.equal(show("2027-07-01"), null);
});

test("40 boxes, future nights empty", () => {
  const nights = L.chillaiNights({ start: "2026-11-01", low: Array(60).fill(-4) });
  assert.deepEqual([nights.length, nights[0].date, nights[9].low, nights[10].low, nights[39].date],
    [40, "2026-12-21", -4, null, "2027-01-29"]);
});

test("season low, rank and badge", () => {
  const stats = (low, date) => L.seasonStats({ start: "2026-11-01", low }, date);
  const s = stats([-1, -5, -3, -4, null], "2026-11-04");
  assert.deepEqual([s.rank, s.coldest.date, s.newLow, s.count], [2, "2026-11-02", false, 4]);
  assert.equal(L.rankText(s), "2nd coldest night so far");
  assert.equal(stats([-1, -5, -6], "2026-11-03").newLow, true);
  assert.equal(stats([-1, -5, -5], "2026-11-03").newLow, false, "a tie is not a new low");
  assert.equal(stats([-1], "2026-11-01").newLow, false, "the first night is not a record");
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22].map(L.ordinal),
    ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
});

test("the season stays on the page until the end of March, even before the morning update", () => {
  const season = { start: "2026-11-01", low: Array(60).fill(-1) }; // saved up to 30 December
  assert.deepEqual(["2026-12-31", "2027-03-31", "2027-04-01"].map((d) => L.sameWinter(season, d)), [true, true, false]);
  assert.equal(L.sameWinter(undefined, D), false);
});

test("same date last year", () => {
  const lastWinter = { start: "2025-11-01", low: Array.from({ length: 151 }, (_, i) => -i) };
  assert.equal(L.lowLastYear(lastWinter, D), -59);
  assert.equal(L.lowLastYear(lastWinter, "2027-01-05"), -65);
  assert.equal(L.sameDateLastYear("2028-02-29"), null);
});

test("freezing hours", () => {
  const h = hours({ temp: (i) => (i >= 19 && i < 34 ? -2 : 3) });
  assert.equal(L.freezingText(L.freezingHours(h, at(D, 12)), at(D, 12)), "Below zero from 7 PM to 10 AM tomorrow.");
  assert.equal(L.freezingText(L.freezingHours(h, at(D, 21)), at(D, 21)), "Below zero now, until 10 AM tomorrow.");
  assert.equal(L.freezingText(L.freezingHours(h, at(NEXT, 2)), at(NEXT, 2)), "Below zero now, until 10 AM.");
  assert.match(L.freezingText(L.freezingHours(hours({ temp: -4 }), at(D)), at(D)), /all of tomorrow/);
  assert.match(L.freezingText(L.freezingHours(hours(), at(D)), at(D)), /above zero/);
});

test("nearest area", () => {
  const areas = [{ id: "a", latitude: 34.2, longitude: 74.7 }, { id: "b", latitude: 34.3, longitude: 75.2 }];
  const near = L.nearestArea(areas, 34.31, 75.2);
  assert.equal(near.area.id, "b");
  assert.ok(Math.abs(near.km - 1.1) < 0.1);
});
