const CLOCK = /\d{1,2}[:.]?\d{2}\s*[AP]\.?M\b\.?/i;
const CALL_HEADING = /\b(incoming|outgoing|missed|rejected|declined|cancell?ed)\b(\s+call\b)?/i;
const WHATSAPP_ROW = /\b(?:voice|video) call\b/i;
const DURATION =
  /^[^A-Za-z0-9]*(?:(\d{1,2})\s*(?:hours?|hrs?|h)\b[\s,]*)?(?:(\d{1,3})\s*(?:minutes?|mins?|m)\b[\s,]*)?(?:(\d{1,2})\s*(?:seconds?|secs?|s)\b)?(?![\s,]*\d)/i;
const READ_TIMEOUT_MS = 45_000;

function durationIn(text: string): number | null {
  const match = DURATION.exec(text);
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  const [hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  if (seconds > 59 || (hours > 0 && minutes > 59)) return null;
  const total = hours * 3600 + minutes * 60 + seconds;
  return total <= 4 * 3600 ? total : null;
}

function minuteOfDay(line: string): number | null {
  const clock = CLOCK.exec(line);
  if (!clock) return null;
  const digits = clock[0].replace(/\D/g, "");
  const hour = Number(digits.slice(0, -2));
  const minute = Number(digits.slice(-2));
  if (hour < 1 || hour > 12 || minute > 59) return null;
  return (hour % 12) * 60 + minute + (/p/i.test(clock[0]) ? 720 : 0);
}

/** WhatsApp's Call info lists the oldest call first, so the latest is found by time. */
function whatsAppDuration(lines: string[]): number | null {
  const start = lines.findIndex((line) => WHATSAPP_ROW.test(line));
  const calls = lines.flatMap((line, i) =>
    WHATSAPP_ROW.test(line) ? [{ line, i, at: minuteOfDay(lines[i + 1] ?? "") }] : [],
  );
  // A gap means a misread call or a second date, either of which could hide the latest call.
  const isWhole =
    calls.every((call, n) => call.at !== null && call.i === start + n * 2) &&
    lines.slice(start).filter((line) => CLOCK.test(line)).length === calls.length;
  if (!isWhole) return null;
  const latest = calls.reduce((a, b) => (b.at! >= a.at! ? b : a));
  return durationIn(latest.line.slice(latest.line.search(WHATSAPP_ROW)).replace(WHATSAPP_ROW, ""));
}

/**
 * The latest call's duration in seconds from a call log's text, or null when it isn't clearly readable.
 * Never falls through to another call: "23s" misread as "235" has to be typed in, not guessed.
 */
export function parseLatestCallDuration(text: string): number | null {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.some((line) => WHATSAPP_ROW.test(line))) return whatsAppDuration(lines);
  const top = lines.findIndex((line) => CALL_HEADING.test(line) || CLOCK.test(line) || durationIn(line) !== null);
  if (top === -1) return null;
  const line = CALL_HEADING.test(lines[top]) && !CLOCK.test(lines[top]) ? (lines[top + 1] ?? "") : lines[top];
  const clock = CLOCK.exec(line);
  if (!clock) return durationIn(line);
  const rest = line.slice(clock.index + clock[0].length);
  // An iPhone has the duration on the line below the time; Android has it right after the time.
  const isBelow = !/[A-Za-z0-9]/.test(rest.replace(CALL_HEADING, ""));
  return durationIn(isBelow ? (lines[lines.indexOf(line) + 1] ?? "") : rest);
}

/** The image enlarged, as dark text on a light background. */
async function enlarge(image: ImageBitmap, top: number, scale: number): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round((image.height - top) * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is not available");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, top, image.width, image.height - top, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sum += data[i];
  }
  if (sum / (data.length / 4) < 128) {
    for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = 255 - data[i];
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

/**
 * Reads the screenshot in the browser, so the image isn't sent anywhere to be read.
 * One reading can take a 3 for an 8, so a duration only counts once two different readings agree on it.
 */
export async function readCallDuration(file: File): Promise<number | null> {
  const { createWorker, PSM } = await import("tesseract.js");
  const image = await createImageBitmap(file);
  const { width, height } = image;
  // Leaves out a full screenshot's status bar, whose clock looks like a call's time.
  const top = height > width * 1.6 ? Math.round(height * 0.04) : 0;

  const base = `${window.location.origin}/ocr`;
  const starting = createWorker("eng", undefined, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    workerBlobURL: false,
  });
  const reading = starting.then(async (worker) => {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const read = async (source: File | HTMLCanvasElement, rectangle?: { left: number; top: number; width: number; height: number }) =>
      parseLatestCallDuration((await worker.recognize(source, rectangle && { rectangle })).data.text);

    const enlarged = await read(await enlarge(image, top, Math.min(2, 1440 / width)));
    const original = await read(file, { left: 0, top, width, height: height - top });
    if (enlarged === original) return enlarged;
    const third = await read(await enlarge(image, top, Math.min(3, 1800 / width)));
    return third === enlarged || third === original ? third : null;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([reading, timeout]);
  } finally {
    clearTimeout(timer);
    reading.catch(() => {});
    image.close();
    starting.then((worker) => worker.terminate()).catch(() => {});
  }
}
