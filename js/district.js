// The district page: every area of one district, coldest first.
import { TEXT, LIMITS } from "./config.js";
import * as L from "./logic.js";
import { h, load, startPage, store, whenText } from "./page.js";
import { districtChart } from "./charts.js";

const $ = (id) => document.getElementById(id);
const view = $("view"), notices = $("notices"), select = $("district");

const withWord = (low) => (low === null ? TEXT.noData : `${L.degrees(low)}, ${L.coldWord(low).word}`);

function show(district, areas, { data: summary, offline }) {
  const now = L.kashmirNow();
  const isLast = summary.lastNight === L.lastNightDate(now), isTonight = summary.tonight === L.tonightDate(now);
  const lastName = isLast ? "last night" : `on the night of ${L.longDate(summary.lastNight)}`;
  const low = (a) => summary.areas[a.id]?.[0] ?? null;
  const tonight = (a) => (isTonight ? summary.areas[a.id]?.[1] ?? null : null);
  const colder = (a, b) => (low(a) ?? Infinity) - (low(b) ?? Infinity);
  const here = areas.filter((a) => a.district === district).sort(colder);
  const coldest = [...areas].sort(colder)[0];
  const say = (a) => [h("strong", {}, a.name), ` (${L.degrees(low(a))})`];

  notices.replaceChildren();
  const tell = (text) => notices.append(h("p", { class: "notice" }, text));
  if (offline) tell(`No internet. This weather was saved ${whenText(summary.updated, now)}.`);
  if (Date.now() - Date.parse(summary.updated) > LIMITS.staleHours * 3600000) tell(`This weather is old. It was last updated ${whenText(summary.updated, now)}.`);

  view.replaceChildren(
    h("h1", {}, district),
    h("p", { class: "card" }, `Coldest in ${district} ${lastName}: `, say(here[0]), ". Coldest in Kashmir: ", say(coldest), ", among the areas we track."),
    districtChart(here.map((a) => ({ name: a.name, low: low(a) }))),
    h("section", { class: "card" }, h("h2", {}, "All areas"), h("p", { class: "soft" }, "Tap an area to open it."),
      h("ul", { class: "places" }, here.map((a) => h("li", {}, h("a", { href: `./?area=${a.id}` },
        h("strong", {}, a.name),
        h("span", {}, `${isLast ? "Last night" : L.longDate(summary.lastNight)}: ${withWord(low(a))}`),
        h("span", {}, `Tonight: ${withWord(tonight(a))}`)))))),
    h("p", { class: "soft" }, TEXT.estimate),
    h("p", { class: "soft" }, `Last updated ${whenText(summary.updated, now)}.`));
}

async function start() {
  startPage();
  try {
    const [{ data: areas }, summary] = await Promise.all([load("data/areas.json"), load("data/summary.json")]);
    const names = [...new Set(areas.map((a) => a.district))];
    select.replaceChildren(...names.map((n) => h("option", { value: n }, n)));
    const wanted = new URLSearchParams(location.search).get("d") ?? areas.find((a) => a.id === store.get("area"))?.district;
    select.value = names.includes(wanted) ? wanted : names[0];
    select.addEventListener("change", () => {
      history.replaceState(null, "", `?d=${encodeURIComponent(select.value)}`);
      show(select.value, areas, summary);
    });
    show(select.value, areas, summary);
  } catch {
    view.replaceChildren(h("p", { class: "notice bad" }, "The page could not load. Please check your internet."),
      h("button", { type: "button", class: "button main wide", onclick: () => location.reload() }, "Try again"));
  }
}
start();
