// The two ECharts charts and the forty boxes. ECharts itself is loaded only when a chart is near the screen.
import { LIMITS, TEXT } from "./config.js";
import { addDays, shortDate, longDate, degrees, coldWord, chillaiNights } from "./logic.js";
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
  let days = 30;
  const box = h("div", { class: "chart", role: "img", "aria-label": "Chart of the coldest and warmest temperature of each day" });
  const redraw = chart(box, "17rem", () => {
    const low = history.low.slice(-days), high = history.high.slice(-days), shown = dates.slice(-days);
    const ink = css("--soft"), size = rem() * 0.8;
    const lineOf = (name, data, color, type) => ({
      name, type: "line", data, showSymbol: days === 10, symbol: "circle", symbolSize: 8, z: 3,
      lineStyle: { width: 2.5, color, type }, itemStyle: { color, borderColor: css("--card"), borderWidth: 1 },
      emphasis: { disabled: true },
    });
    return {
      animation: !still, animationDuration: 300,
      grid: { left: 4, right: 14, top: 14, bottom: 4, containLabel: true },
      xAxis: { type: "category", boundaryGap: false, data: shown.map(shortDate), axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: ink, fontSize: size, hideOverlap: true, margin: 10 } },
      yAxis: { type: "value", axisLabel: { color: ink, fontSize: size, formatter: (v) => String(v).replace("-", "\u2212") + "°" },
        splitLine: { lineStyle: { color: css("--line"), width: 1 } }, min: (v) => Math.min(-5, Math.floor(v.min / 5) * 5), max: (v) => Math.max(5, Math.ceil(v.max / 5) * 5), interval: 5 },
      tooltip: { trigger: "axis", ...tooltip(), formatter: (items) => {
        const i = items[0].dataIndex;
        return `<b>${longDate(shown[i])}</b><br>Night: ${degrees(low[i])}<br>Day: ${degrees(high[i])}`;
      } },
      series: [
        // The band: an unseen line at the low, with the gap up to the high stacked on it.
        { type: "line", stack: "band", stackStrategy: "all", data: low.map((v, i) => (high[i] === null ? null : v)), symbol: "none", lineStyle: { opacity: 0 }, silent: true },
        { type: "line", stack: "band", stackStrategy: "all", data: high.map((v, i) => (v === null || low[i] === null ? null : v - low[i])), symbol: "none",
          lineStyle: { opacity: 0 }, areaStyle: { color: css("--band"), opacity: 1 }, silent: true },
        { ...lineOf("Night", low, css("--low"), "solid"), markLine: { silent: true, symbol: "none", animation: false, data: [{ yAxis: 0 }],
          lineStyle: { color: css("--ink"), width: 2, type: "solid" },
          label: { formatter: "0° water freezes", position: "insideStartBottom", color: css("--ink"), fontSize: size, backgroundColor: css("--card"), padding: [1, 4], borderRadius: 4 } } },
        lineOf("Day", high, css("--high"), "dashed"),
      ],
    };
  });

  const buttons = [10, 20, 30].map((n) => h("button", { type: "button", class: "button", "aria-pressed": String(n === days), onclick: () => {
    days = n;
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String([10, 20, 30][i] === n)));
    redraw();
  } }, `${n} days`));

  return h("section", { class: "card" },
    h("h2", {}, "The last 30 days"),
    h("div", { class: "toggle" }, buttons),
    h("p", { class: "key" }, h("span", {}, h("i", { class: "high" }), "Warmest of the day"), h("span", {}, h("i", { class: "low" }), "Coldest of the night")),
    box,
    h("p", { class: "explain" }, "The blue line shows how cold each night was. The orange line shows how warm each day was. Below the zero line, water freezes."),
    h("details", {}, h("summary", {}, "See the numbers"), h("table", {},
      h("tr", {}, h("th", {}, "Date"), h("th", {}, "Night"), h("th", {}, "Day")),
      dates.map((d, i) => h("tr", {}, h("td", {}, shortDate(d)), h("td", {}, degrees(history.low[i])), h("td", {}, degrees(history.high[i])))).reverse())));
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
  const says = h("p", { "aria-live": "polite", class: "line" }, "Tap a box to see that night.");
  const boxes = nights.map((n) => {
    const text = n.low !== null ? `${degrees(n.low)}, ${coldWord(n.low).word}` : n.date > today ? "Not here yet" : TEXT.noData;
    const button = h("button", {
      type: "button", class: `box ${n.low === null ? "future" : "c" + shade(n.low)}`, "aria-pressed": "false",
      "aria-label": `Day ${n.day}, ${longDate(n.date)}: ${text}`,
      onclick: () => {
        boxes.forEach((b) => b.firstChild.setAttribute("aria-pressed", String(b.firstChild === button)));
        says.textContent = `Day ${n.day}, night of ${longDate(n.date)}: ${text}`;
      },
    }, n.low === null ? String(n.day) : String(Math.round(n.low) + 0).replace("-", "\u2212") + "°");
    return h("li", {}, button);
  });
  return [h("ul", { class: "boxes" }, boxes), says,
    h("p", { class: "explain" }, "Each box is one night. A darker box means a colder night. Boxes with a dashed line are nights still to come, with their day number.")];
}
