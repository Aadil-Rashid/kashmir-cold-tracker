// The 1080 x 1080 picture for WhatsApp, drawn in the browser.
import { TEXT } from "./config.js";
import { coldWord, wholeDegrees, inWords, longDate, chillai, degrees } from "./logic.js";

const SIZE = 1080, PAD = 70;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';
const COLOURS = { mild: ["#2f5d46", "#1d3b2c"], cold: ["#1a6a9c", "#0b3a5c"], freezing: ["#1d6fd0", "#0c3872"],
  verycold: ["#6b35b8", "#34156a"], danger: ["#5b30a8", "#22093f"] };

/** info: {place, date, low, lastYear} */
export function drawCard(info) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext("2d");
  const word = coldWord(info.low);
  const paint = c.createLinearGradient(0, 0, 0, SIZE);
  COLOURS[word.key].forEach((colour, i) => paint.addColorStop(i, colour));
  c.fillStyle = paint;
  c.fillRect(0, 0, SIZE, SIZE);
  c.fillStyle = "#ffffff";
  c.textBaseline = "alphabetic";

  const font = (size, weight = 700) => { c.font = `${weight} ${size}px ${FONT}`; };
  /** Writes one line, made smaller if it is too wide. */
  const fit = (text, x, y, size, weight, width = SIZE - 2 * PAD) => {
    do { font(size, weight); size -= 2; } while (c.measureText(text).width > width && size > 24);
    c.fillText(text, x, y);
    return c.measureText(text).width;
  };
  const wrap = (text, y, size, weight, gap) => {
    font(size, weight);
    let row = "";
    for (const part of text.split(" ")) {
      if (c.measureText(`${row} ${part}`).width > SIZE - 2 * PAD) { c.fillText(row, PAD, y); row = part; y += gap; }
      else row = row ? `${row} ${part}` : part;
    }
    c.fillText(row, PAD, y);
  };

  fit(info.place, PAD, 150, 96, 800);
  fit(`Night of ${longDate(info.date, true)}`, PAD, 220, 50, 500);

  const wide = fit(`${String(wholeDegrees(info.low)).replace("-", "\u2212")}°C`, PAD - 8, 500, 280, 800, 700);
  // The word sits in a white label so it is readable even in a tiny preview.
  font(info.low < -10 ? 50 : 64, 800);
  const label = word.word.split(" ");
  const x = PAD + wide + 30, w = Math.max(...label.map((t) => c.measureText(t).width)) + 50;
  const step = 66, top = 500 - 30 - label.length * step;
  if (x + w <= SIZE - 20) {
    c.beginPath();
    c.roundRect(x, top, w, label.length * step + 24, 26);
    c.fill();
    c.fillStyle = COLOURS[word.key][1];
    label.forEach((t, i) => c.fillText(t, x + 25, top + 58 + i * step));
    c.fillStyle = "#ffffff";
    fit(inWords(info.low), PAD, 580, 54, 600);
  } else fit(`${word.word}. ${inWords(info.low)}`, PAD, 580, 54, 700);

  const period = chillai(info.date);
  let y = 685;
  if (period?.day) { fit(`${period.name}: day ${period.day} of ${period.days}`, PAD, y, 58, 800); y += 72; }
  fit(info.lastYear === null ? `Same date last year: ${TEXT.noData}` : `Same date last year: ${degrees(info.lastYear)}`, PAD, y, 50, 500);

  c.fillStyle = "rgba(255,255,255,.16)";
  c.fillRect(0, 805, SIZE, 275);
  c.fillStyle = "#ffffff";
  wrap(info.low < 0 ? "Never sleep with a bukhari, charcoal or gas heater burning in a closed room." : "Nights can turn cold fast. Keep warm clothes ready.", 872, 46, 700, 58);
  fit(info.address, PAD, 1035, 38, 500);
  return canvas;
}

export async function shareCard(info) {
  const canvas = drawCard(info);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  const file = new File([blob], `cold-${info.date}.png`, { type: "image/png" });
  const text = `${info.place}: ${degrees(info.low)} last night. See your area: ${info.link}`;
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return "shared";
    } catch (error) {
      if (error.name === "AbortError") return "closed";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return "saved";
}
