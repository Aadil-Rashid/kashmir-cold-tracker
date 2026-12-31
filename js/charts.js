// The two ECharts charts and the forty boxes. ECharts itself is loaded only when a chart is near the screen.
import { LIMITS, TEXT } from "./config.js";
import { addDays, shortDate, longDate, weekday, degrees, coldWord, chillaiNights } from "./logic.js";
import { h } from "./page.js";

let library;
const echarts = () => (library ??= import("./vendor/echarts.min.js"));

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
// Chart labels stop growing at 22px so they are not cut off. The same numbers are also given as text.
const rem = () => Math.min(22, parseFloat(getComputedStyle(document.documentElement).fontSize));
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Draws when the box scrolls near, and again when the size or the colours change. */
function chart(box, height, option) {
  box.style.height = height;
  box.textContent = "Loading the chart…";
  let instance;
  const draw = async () => {
    try {
      const { init } = await echarts();
      if (!instance) { box.textContent = ""; instance = init(box, null, { renderer: "svg" }); }
      instance.setOption({ textStyle: { fontFamily: getComputedStyle(document.body).fontFamily }, ...option() }, true);
    } catch {
      box.style.height = "auto";
      box.textContent = "The chart could not load. The numbers are in the list below.";
    }
  };
  const watch = new IntersectionObserver((seen) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    watch.disconnect();
    draw();
    new ResizeObserver(() => instance?.resize()).observe(box);
    document.addEventListener("themechange", () => box.isConnected && draw());
  }, { rootMargin: "300px" });
  watch.observe(box);
  return () => instance && draw();
}

const tooltip = () => ({
  confine: true, backgroundColor: css("--card"), borderColor: css("--line"),
  textStyle: { color: css("--ink"), fontSize: rem() * 0.9 },
});

// ---------- 30 days ----------

export function monthChart(history) {
  const dates = history.low.map((_, i) => addDays(history.start, i));
  let days = 10;
  const title = h("h2", {});
  const box = h("div", { class: "chart", role: "img", "aria-label": "Chart of the warmest and coldest temperature of each day. The same numbers are in the list below." });
  /** The newest day has its night first; its warmest hour is only known the next morning. */
  const dayText = (v, newest) => (v === null && newest ? "Not known yet" : degrees(v));
  const degree = (v) => `${Math.round(v) + 0}°`.replace("-", "\u2212");

  const redraw = chart(box, "19rem", () => {
    const low = history.low.slice(-days), high = history.high.slice(-days), shown = dates.slice(-days);
    const ink = css("--soft"), size = rem() * 0.8, all = days === 10;
    const coldest = low.indexOf(Math.min(...low.filter((v) => v !== null)));
    const warmest = high.indexOf(Math.max(...high.filter((v) => v !== null)));
    /** Every point has its number in the 10-day view. In the longer views only the warmest day and the coldest night do. */
    const lineOf = (name, values, color, type, marked, position) => ({
      name, type: "line", smooth: 0.3, smoothMonotone: "x", symbol: "circle", showSymbol: true, z: 6,
      data: values.map((value, i) => ({ value, symbolSize: all || i === marked ? 10 : 0,
        label: { show: value !== null && (all || i === marked), position,
          align: all ? "center" : i < 3 ? "left" : i > days - 4 ? "right" : "center", distance: 6, formatter: degree(value ?? 0),
          color: css("--ink"), fontSize: size * (all ? 1 : 1.12), fontWeight: 700, textBorderColor: css("--card"), textBorderWidth: 3 } })),
      lineStyle: { width: 3, color, type }, itemStyle: { color, borderColor: css("--card"), borderWidth: 2 }, emphasis: { scale: false },
    });
    const room = (v, way) => (Math[way === 1 ? "ceil" : "floor"]((v + way * 3.5) / 5) * 5); // space for the numbers
    return {
      animation: !still, animationDuration: 300,
      grid: { left: 4, right: size * 1.2, top: 8, bottom: 4, containLabel: true },
      xAxis: { type: "category", boundaryGap: true, data: shown.map(shortDate), axisLine: { show: false }, axisTick: { show: false },
        axisPointer: { lineStyle: { color: css("--soft"), width: 1.5, type: "solid" } },
        axisLabel: { color: ink, fontSize: size, hideOverlap: true, margin: 10 } },
      yAxis: { type: "value", interval: 5, // With a number on every point, only the zero line needs its name.
        axisLabel: { color: ink, fontSize: size, formatter: (v) => (all && v !== 0 ? "" : degree(v)) },
        splitLine: { lineStyle: { color: css("--line"), width: 1 } },
        min: (v) => Math.min(-5, room(v.min, -1)), max: (v) => Math.max(5, room(v.max, 1)) },
      tooltip: { trigger: "axis", ...tooltip(), padding: [10, 14], confine: false,
        // Above the chart, so that it never covers the lines.
        position: ([x], _, __, ___, { contentSize: [w, tall], viewSize: [wide] }) => [Math.max(0, Math.min(x - w / 2, wide - w)), 4 - tall], formatter: (items) => {
        const i = items[0].dataIndex;
        const row = (color, name, value) => `<div style="display:flex;align-items:center;gap:8px;margin-top:4px">` +
          `<i style="width:12px;height:12px;border-radius:50%;background:${color}"></i>${name}<b style="margin-left:auto;padding-left:14px;font-size:1.25em">${value}</b></div>`;
        return `<b>${weekday(shown[i])}, ${longDate(shown[i])}</b>${row(css("--high"), "Day", dayText(high[i], i === shown.length - 1))}${row(css("--low"), "Night", degrees(low[i]))}`;
      } },
      series: [
        // The band: an unseen line at the low, with the gap up to the high stacked on it.
        { type: "line", smooth: 0.3, smoothMonotone: "x", stack: "band", stackStrategy: "all", data: low.map((v, i) => (high[i] === null ? null : v)), symbol: "none", lineStyle: { opacity: 0 }, silent: true,
          // The zero line sits here so that the numbers are drawn on top of it.
          markLine: { silent: true, symbol: "none", animation: false, data: [{ yAxis: 0 }], label: { show: false },
            lineStyle: { color: css("--ink"), width: 2, type: "solid" } } },
        { type: "line", smooth: 0.3, smoothMonotone: "x", stack: "band", stackStrategy: "all", data: high.map((v, i) => (v === null || low[i] === null ? null : v - low[i])), symbol: "none",
          lineStyle: { opacity: 0 }, areaStyle: { opacity: 0.16, color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [{ offset: 0, color: css("--high") }, { offset: 1, color: css("--low") }] } }, silent: true },
        { ...lineOf("Day", high, css("--high"), [7, 4], warmest, "top") },
        { ...lineOf("Night", low, css("--low"), "solid", coldest, "bottom"),
          markArea: { silent: true, animation: false, data: [[{ yAxis: 0 }, { yAxis: -100 }]], itemStyle: { color: css("--freeze-zone") } } },
      ],
    };
  });

  const name = () => { title.textContent = `The last ${days} days`; };
  name();
  const buttons = [10, 20, 30].map((n) => h("button", { type: "button", class: "button", "aria-pressed": String(n === days), onclick: () => {
    days = n;
    name();
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String([10, 20, 30][i] === n)));
    redraw();
  } }, `${n} days`));

  return h("section", { class: "card" }, title,
    h("div", { class: "toggle" }, buttons),
    h("p", { class: "key" },
      h("span", {}, h("i", { class: "high" }), "Day (warmest)"),
      h("span", {}, h("i", { class: "low" }), "Night (coldest)"),
      h("span", {}, h("i", { class: "zone" }), "Below 0°: water freezes")),
    box,
    h("p", { class: "explain" }, "The blue line shows how cold each night was. The orange line shows how warm each day was. Below the zero line, water freezes."),
    h("details", {}, h("summary", {}, "See the numbers"), h("table", {},
      h("tr", {}, h("th", {}, "Date"), h("th", {}, "Day"), h("th", {}, "Night")),
      dates.map((d, i) => h("tr", {}, h("td", {}, shortDate(d)), h("td", {}, dayText(history.high[i], i === dates.length - 1)), h("td", {}, degrees(history.low[i])))).reverse())));
}

// ---------- Areas in a district ----------

/** rows: [{name, low}], coldest first. */
export function districtChart(rows) {
  const known = rows.filter((r) => r.low !== null);
  // Bars grow from 0, or from the mildest night when some areas stayed above 0, so longer always means colder.
  const base = Math.max(0, Math.ceil(Math.max(...known.map((r) => r.low))));
  const box = h("div", { class: "chart", role: "img", "aria-label": "Bar chart of last night in each area, coldest first. The same numbers are in the list below." });
  chart(box, `${(known.length * 2.1 + 0.5) * rem()}px`, () => {
    const size = rem() * 0.85;
    const narrow = box.clientWidth < 24 * rem();
    return {
      animation: !still, animationDuration: 300,
      grid: { left: size, right: size * 4.2, top: 4, bottom: 4, containLabel: true },
      xAxis: { type: "value", show: false, min: 0 },
      yAxis: { type: "category", inverse: true, data: known.map((r) => r.name), axisLine: { lineStyle: { color: css("--soft") } }, axisTick: { show: false },
        axisLabel: { color: css("--ink"), fontSize: size, interval: 0, width: narrow ? box.clientWidth * 0.42 : undefined, overflow: "break", lineHeight: size * 1.05 } },
      tooltip: { trigger: "item", ...tooltip(), formatter: (p) => `<b>${known[p.dataIndex].name}</b><br>${degrees(known[p.dataIndex].low)}, ${coldWord(known[p.dataIndex].low).word}` },
      series: [{ type: "bar", barMaxWidth: 22, barCategoryGap: "25%", itemStyle: { borderRadius: [0, 4, 4, 0] },
        data: known.map((r) => ({ value: Math.max(base - r.low, 0.15), itemStyle: { color: css(`--${coldWord(r.low).key}`) } })),
        label: { show: true, position: "right", color: css("--ink"), fontSize: size, fontWeight: 600, formatter: (p) => degrees(known[p.dataIndex].low) } }],
    };
  });
  return h("section", { class: "card" }, h("h2", {}, "Last night in each area"), box,
    h("p", { class: "explain" }, "A longer bar means a colder night."));
}

// ---------- Forty boxes ----------

const shade = (low) => (low > 0 ? 0 : low >= -2.5 ? 1 : low >= LIMITS.pipesBelow ? 2 : low >= -7.5 ? 3 : low >= LIMITS.severeBelow ? 4 : 5);

export function fortyBoxes(season, today) {
  const nights = chillaiNights(season);
  const says = h("p", { "aria-live": "polite", class: "says" });
  const text = (n) => (n.low !== null ? `${degrees(n.low)}, ${coldWord(n.low).word}` : n.date > today ? "Not here yet" : TEXT.noData);
  const choose = (chosen) => {
    boxes.forEach((b, i) => b.firstChild.setAttribute("aria-pressed", String(nights[i] === chosen)));
    says.replaceChildren(h("strong", {}, `Night of ${longDate(chosen.date)}: ${text(chosen)}`), ` (day ${chosen.day} of ${nights.length})`);
  };
  const boxes = nights.map((n) => h("li", {}, h("button", {
    type: "button", class: `box ${n.low === null ? "future" : "c" + shade(n.low)}`, "aria-pressed": "false",
    "aria-label": `Day ${n.day}, ${longDate(n.date)}: ${text(n)}`, onclick: () => choose(n),
  }, h("small", {}, shortDate(n.date)), h("b", {}, n.low === null ? (n.date > today ? "" : "\u2013") : `${Math.round(n.low) + 0}°`.replace("-", "\u2212")))));
  const known = nights.filter((n) => n.low !== null);
  if (known.length) choose(known.at(-1)); else says.textContent = "Tap a box to see that night.";
  return [says, h("ul", { class: "boxes" }, boxes),
    h("p", { class: "shades", "aria-hidden": "true" }, "Less cold", [0, 1, 2, 3, 4, 5].map((i) => h("i", { class: `c${i}` })), "Colder"),
    h("p", { class: "explain" }, "Each box is one night. A darker box means a colder night. Tap a box to read it. Boxes with a dashed line are still to come.")];
}
